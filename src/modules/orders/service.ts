import "server-only";

import { randomBytes } from "node:crypto";
import { Prisma, type OrderStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { writeAuditLog } from "@/modules/audit/service";
import { can, type PermissionActor } from "@/modules/identity/permissions";
import {
  AuthenticationRequiredError,
  PermissionDeniedError,
  loadCurrentActor,
  requirePermission,
} from "@/modules/identity/service";
import {
  idempotencyDigest,
  InvalidCheckoutError,
  isValidOrderTransition,
  normalizeAlgerianPhone,
  normalizePhoneForComparison,
  OrderConflictError,
  percentDiscountDzd,
  phonesMatchConstantTime,
  PUBLIC_ACTOR,
} from "./core";
import {
  checkoutSchema,
  orderListSchema,
  trackingSchema,
  transitionOrderSchema,
  type CheckoutInput,
} from "./schemas";

const DUPLICATE_WINDOW_MILLISECONDS = 10 * 60 * 1000;

export class PublicRateLimitError extends Error {
  constructor() {
    super("Request could not be processed");
    this.name = "PublicRateLimitError";
  }
}

export class DuplicateOrderReviewError extends Error {
  constructor() {
    super("A similar recent order needs review");
    this.name = "DuplicateOrderReviewError";
  }
}

function assertPublicPermission(action: "checkout" | "track"): void {
  if (!can(PUBLIC_ACTOR, action, { type: "storefront" })) {
    throw new Error("Public service permission is not configured");
  }
}

function requireBranchPermission(
  actor: PermissionActor,
  action: string,
  resource: string,
  branchId: string,
): void {
  if (!can(actor, action, { type: resource, branchId })) {
    throw new OrderConflictError();
  }
}

function canonicalItems(items: CheckoutInput["items"]) {
  const quantities = new Map<string, number>();
  for (const item of items) {
    quantities.set(
      item.variantId,
      (quantities.get(item.variantId) ?? 0) + item.quantity,
    );
  }
  if ([...quantities.values()].some((quantity) => quantity > 20)) {
    throw new InvalidCheckoutError();
  }
  return [...quantities.entries()]
    .map(([variantId, quantity]) => ({ variantId, quantity }))
    .sort((a, b) => a.variantId.localeCompare(b.variantId));
}

function sameItems(
  left: ReadonlyArray<{ variantId: string; quantity: number }>,
  right: ReadonlyArray<{ variantId: string; quantity: number }>,
): boolean {
  return (
    left.length === right.length &&
    left.every(
      (item, index) =>
        item.variantId === right[index]?.variantId &&
        item.quantity === right[index]?.quantity,
    )
  );
}

function matchesExistingPayload(
  order: {
    customerNameSnapshot: string;
    phoneSnapshot: string;
    deliveryType: string;
    pickupBranchId: string | null;
    wilayaId: string | null;
    communeId: string | null;
    addressSnapshot: string | null;
    couponId: string | null;
    items: ReadonlyArray<{ variantId: string; quantity: number }>;
  },
  input: CheckoutInput,
  normalizedPhone: string,
  couponId: string | null,
): boolean {
  return (
    order.customerNameSnapshot === input.customerName.trim() &&
    order.phoneSnapshot === normalizedPhone &&
    order.deliveryType === input.deliveryType &&
    order.pickupBranchId === (input.pickupBranchId ?? null) &&
    order.wilayaId === (input.wilayaId ?? null) &&
    order.communeId === (input.communeId ?? null) &&
    order.addressSnapshot === (input.address?.trim() ?? null) &&
    order.couponId === couponId &&
    sameItems(
      [...order.items]
        .map(({ variantId, quantity }) => ({ variantId, quantity }))
        .sort((a, b) => a.variantId.localeCompare(b.variantId)),
      canonicalItems(input.items),
    )
  );
}

function safeOrderResult(order: {
  publicCode: string;
  status: OrderStatus;
  totalDzd: number;
}) {
  return {
    publicCode: order.publicCode,
    status: order.status,
    totalDzd: order.totalDzd,
  };
}

async function newPublicCode(
  transaction: Prisma.TransactionClient,
): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = randomBytes(7).toString("hex").toUpperCase();
    const existing = await transaction.order.findUnique({
      where: { publicCode: candidate },
      select: { id: true },
    });
    if (!existing) {
      return candidate;
    }
  }
  throw new Error("Unable to allocate a unique public order code");
}

export async function submitCheckout(
  rawInput: unknown,
  clientIp: string,
): Promise<{ order: ReturnType<typeof safeOrderResult>; replayed: boolean }> {
  assertPublicPermission("checkout");

  const ipLimit = await checkRateLimit(`checkout:ip:${clientIp}`, {
    limit: 100,
    windowSeconds: 15 * 60,
  });
  if (!ipLimit.allowed) {
    throw new PublicRateLimitError();
  }

  const parsed = checkoutSchema.safeParse(rawInput);
  if (!parsed.success || parsed.data.website) {
    throw new InvalidCheckoutError();
  }
  const input = parsed.data;
  const normalizedPhone = normalizeAlgerianPhone(input.phone);
  const phoneLimit = await checkRateLimit(
    `checkout:phone:${normalizedPhone}`,
    { limit: 5, windowSeconds: 60 * 60 },
  );
  if (!phoneLimit.allowed) {
    throw new PublicRateLimitError();
  }

  const items = canonicalItems(input.items);
  const idempotencyKeyHash = idempotencyDigest(input.idempotencyKey);

  try {
    return await prisma.$transaction(
    async (transaction) => {
      await transaction.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtext(${normalizedPhone}))
      `;

      const existingOrder = await transaction.order.findUnique({
        where: { idempotencyKey: idempotencyKeyHash },
        include: {
          items: { select: { variantId: true, quantity: true } },
          coupon: { select: { id: true, code: true } },
        },
      });

      const couponCode = input.couponCode?.trim().toUpperCase() ?? null;
      if (existingOrder) {
        const sameCoupon =
          (existingOrder.coupon?.code ?? null) === couponCode;
        if (
          !sameCoupon ||
          !matchesExistingPayload(
            existingOrder,
            input,
            normalizedPhone,
            existingOrder.couponId,
          )
        ) {
          throw new OrderConflictError();
        }
        return { order: safeOrderResult(existingOrder), replayed: true };
      }

      const coupon = couponCode
        ? await transaction.coupon.findFirst({
            where: { code: couponCode, isActive: true, deletedAt: null },
            select: {
              id: true,
              discountType: true,
              discountValue: true,
              maxDiscountDzd: true,
              minimumSubtotalDzd: true,
              usageLimit: true,
              usageCount: true,
              startsAt: true,
              expiresAt: true,
            },
          })
        : null;

      if (couponCode && !coupon) {
        throw new InvalidCheckoutError();
      }

      const now = new Date();
      const duplicateSince = new Date(
        now.getTime() - DUPLICATE_WINDOW_MILLISECONDS,
      );
      const recentOrders = await transaction.order.findMany({
        where: {
          phoneSnapshot: normalizedPhone,
          createdAt: { gte: duplicateSince },
          deletedAt: null,
        },
        include: {
          items: { select: { variantId: true, quantity: true } },
        },
        take: 20,
      });
      if (
        recentOrders.some((order) =>
          matchesExistingPayload(
            order,
            input,
            normalizedPhone,
            coupon?.id ?? null,
          ),
        )
      ) {
        throw new DuplicateOrderReviewError();
      }

      if (input.deliveryType === "PICKUP") {
        const branch = await transaction.branch.findFirst({
          where: {
            id: input.pickupBranchId,
            isActive: true,
            deletedAt: null,
          },
          select: { id: true },
        });
        if (!branch) {
          throw new InvalidCheckoutError();
        }
      } else {
        const commune = await transaction.commune.findFirst({
          where: {
            id: input.communeId,
            wilayaId: input.wilayaId,
            isActive: true,
            wilaya: { isActive: true },
          },
          select: { id: true },
        });
        if (!commune) {
          throw new InvalidCheckoutError();
        }
      }

      const variants = await transaction.variant.findMany({
        where: {
          id: { in: items.map((item) => item.variantId) },
          isActive: true,
          deletedAt: null,
          product: {
            isActive: true,
            deletedAt: null,
          },
        },
        select: {
          id: true,
          sku: true,
          size: true,
          color: true,
          priceDzd: true,
          costDzd: true,
          product: {
            select: {
              nameAr: true,
              nameFr: true,
            },
          },
          stockLevels: {
            where: {
              branch: { isActive: true, deletedAt: null },
            },
            select: { quantity: true },
          },
        },
      });
      if (variants.length !== items.length) {
        throw new InvalidCheckoutError();
      }

      const variantById = new Map(variants.map((variant) => [variant.id, variant]));
      let subtotalDzd = 0;
      const orderItems = items.map((item) => {
        const variant = variantById.get(item.variantId);
        if (!variant) {
          throw new InvalidCheckoutError();
        }
        const availableQuantity = variant.stockLevels.reduce(
          (sum, level) => sum + level.quantity,
          0,
        );
        if (availableQuantity < item.quantity) {
          throw new OrderConflictError();
        }
        const lineTotalDzd = variant.priceDzd * item.quantity;
        if (!Number.isSafeInteger(lineTotalDzd)) {
          throw new InvalidCheckoutError();
        }
        subtotalDzd += lineTotalDzd;
        return {
          variantId: variant.id,
          skuSnapshot: variant.sku,
          productNameAr: variant.product.nameAr,
          productNameFr: variant.product.nameFr,
          sizeSnapshot: variant.size,
          colorSnapshot: variant.color,
          quantity: item.quantity,
          unitPriceDzd: variant.priceDzd,
          unitCostDzd: variant.costDzd,
          lineTotalDzd,
        };
      });

      if (!Number.isSafeInteger(subtotalDzd)) {
        throw new InvalidCheckoutError();
      }

      let discountDzd = 0;
      if (coupon) {
        if (
          (coupon.startsAt && coupon.startsAt > now) ||
          (coupon.expiresAt && coupon.expiresAt <= now) ||
          subtotalDzd < coupon.minimumSubtotalDzd
        ) {
          throw new InvalidCheckoutError();
        }
        discountDzd =
          coupon.discountType === "FIXED_DZD"
            ? Math.min(coupon.discountValue, subtotalDzd)
            : percentDiscountDzd(
                subtotalDzd,
                coupon.discountValue,
                coupon.maxDiscountDzd,
              );
      }

      let shippingDzd = 0;
      if (input.deliveryType !== "PICKUP") {
        const rates = await transaction.shippingRate.findMany({
          where: {
            wilayaId: input.wilayaId,
            deliveryType: input.deliveryType,
            isActive: true,
            deletedAt: null,
            OR: [{ communeId: input.communeId }, { communeId: null }],
          },
          orderBy: { communeId: "desc" },
          select: { priceDzd: true, communeId: true },
          take: 2,
        });
        const rate =
          rates.find((candidate) => candidate.communeId === input.communeId) ??
          rates.find((candidate) => candidate.communeId === null);
        if (!rate) {
          throw new InvalidCheckoutError();
        }
        shippingDzd = rate.priceDzd;
      }

      if (coupon) {
        const couponClaim = await transaction.coupon.updateMany({
          where: {
            id: coupon.id,
            isActive: true,
            deletedAt: null,
            usageCount: coupon.usageLimit
              ? { lt: coupon.usageLimit }
              : { gte: 0 },
            OR: [
              { startsAt: null },
              { startsAt: { lte: now } },
            ],
            AND: [
              {
                OR: [
                  { expiresAt: null },
                  { expiresAt: { gt: now } },
                ],
              },
            ],
          },
          data: { usageCount: { increment: 1 } },
        });
        if (couponClaim.count !== 1) {
          throw new OrderConflictError();
        }
      }

      const customer = await transaction.customer.upsert({
        where: { normalizedPhone: normalizedPhone.replace(/\D/g, "") },
        create: {
          normalizedPhone: normalizedPhone.replace(/\D/g, ""),
          phoneE164: normalizedPhone,
          fullName: input.customerName.trim(),
        },
        update: { fullName: input.customerName.trim() },
        select: { id: true },
      });
      const publicCode = await newPublicCode(transaction);
      const order = await transaction.order.create({
        data: {
          publicCode,
          idempotencyKey: idempotencyKeyHash,
          customerId: customer.id,
          deliveryType: input.deliveryType,
          pickupBranchId:
            input.deliveryType === "PICKUP" ? input.pickupBranchId : null,
          wilayaId: input.wilayaId ?? null,
          communeId: input.communeId ?? null,
          addressSnapshot: input.address?.trim() ?? null,
          customerNameSnapshot: input.customerName.trim(),
          phoneSnapshot: normalizedPhone,
          subtotalDzd,
          discountDzd,
          shippingDzd,
          totalDzd: subtotalDzd - discountDzd + shippingDzd,
          couponId: coupon?.id ?? null,
          items: { create: orderItems },
          statusLogs: {
            create: { toStatus: "NEW", note: "Order submitted online" },
          },
        },
        select: {
          publicCode: true,
          status: true,
          totalDzd: true,
          id: true,
        },
      });

      await writeAuditLog(
        {
          action: "checkout.order.submitted",
          entityType: "Order",
          entityId: order.id,
          metadata: {
            itemCount: items.length,
            totalDzd: order.totalDzd,
            deliveryType: input.deliveryType,
          },
        },
        transaction,
      );

      return { order: safeOrderResult(order), replayed: false };
    },
    { maxWait: 5_000, timeout: 15_000 },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      ["P2002", "P2034"].includes(error.code)
    ) {
      const replay = await prisma.order.findUnique({
        where: { idempotencyKey: idempotencyKeyHash },
        include: {
          items: { select: { variantId: true, quantity: true } },
          coupon: { select: { id: true, code: true } },
        },
      });
      if (
        replay &&
        (replay.coupon?.code ?? null) ===
          (input.couponCode?.trim().toUpperCase() ?? null) &&
        matchesExistingPayload(
          replay,
          input,
          normalizedPhone,
          replay.couponId,
        )
      ) {
        return { order: safeOrderResult(replay), replayed: true };
      }
    }
    throw error;
  }
}

export async function lookupPublicTracking(
  rawInput: unknown,
  clientIp: string,
): Promise<{
  publicCode: string;
  status: OrderStatus;
  deliveryType: string;
  trackingStatus: string | null;
  trackingReference: string | null;
} | null> {
  assertPublicPermission("track");
  const ipLimit = await checkRateLimit(`tracking:ip:${clientIp}`, {
    limit: 30,
    windowSeconds: 15 * 60,
  });
  const parsed = trackingSchema.safeParse(rawInput);
  if (!parsed.success) {
    if (!ipLimit.allowed) {
      throw new PublicRateLimitError();
    }
    return null;
  }

  const phone = normalizePhoneForComparison(parsed.data.phone);
  const phoneLimit = await checkRateLimit(`tracking:phone:${phone}`, {
    limit: 10,
    windowSeconds: 15 * 60,
  });
  if (!ipLimit.allowed || !phoneLimit.allowed) {
    throw new PublicRateLimitError();
  }

  const order = await prisma.order.findUnique({
    where: { publicCode: parsed.data.publicCode },
    select: {
      publicCode: true,
      status: true,
      deliveryType: true,
      phoneSnapshot: true,
      shipment: {
        select: {
          status: true,
          trackingReference: true,
        },
      },
    },
  });
  const match =
    order &&
    phonesMatchConstantTime(
      order.phoneSnapshot,
      normalizeAlgerianPhone(parsed.data.phone),
    );
  if (!match || !order) {
    return null;
  }

  return {
    publicCode: order.publicCode,
    status: order.status,
    deliveryType: order.deliveryType,
    trackingStatus: order.shipment?.status ?? null,
    trackingReference: order.shipment?.trackingReference ?? null,
  };
}

function permissionForStatus(status: OrderStatus): {
  action: string;
  resource: string;
} {
  switch (status) {
    case "CONFIRMED":
      return { action: "confirm", resource: "orders" };
    case "CANCELLED":
      return { action: "cancel", resource: "orders" };
    case "PREPARING":
    case "READY_TO_SHIP":
      return { action: "prepare", resource: "orders" };
    case "SHIPPED":
    case "OUT_FOR_DELIVERY":
    case "DELIVERED":
    case "RETURNED":
      return { action: "manage", resource: "shipping" };
    case "NEW":
    case "NO_ANSWER":
      return { action: "manage", resource: "orders" };
  }
}

export async function transitionOrder(
  rawInput: unknown,
): Promise<{ id: string; status: OrderStatus }> {
  const input = transitionOrderSchema.parse(rawInput);
  const orderScope = await prisma.order.findFirst({
    where: { id: input.orderId, deletedAt: null },
    select: { fulfillmentBranchId: true, status: true },
  });
  if (!orderScope) {
    throw new OrderConflictError();
  }

  if (input.toStatus === "CONFIRMED" && !input.fulfillmentBranchId) {
    throw new InvalidCheckoutError();
  }
  const branchId =
    input.toStatus === "CONFIRMED"
      ? input.fulfillmentBranchId
      : orderScope.fulfillmentBranchId;
  const permission = permissionForStatus(input.toStatus);
  const actor = await requirePermission(permission.action, {
    type: permission.resource,
    branchId,
  });
  if (actor.roleKey !== "OWNER" && input.fulfillmentBranchId) {
    requireBranchPermission(
      actor,
      permission.action,
      permission.resource,
      input.fulfillmentBranchId,
    );
  }

  return prisma.$transaction(
    async (transaction) => {
      const order = await transaction.order.findFirst({
        where: { id: input.orderId, deletedAt: null },
        include: { items: true },
      });
      if (!order) {
        throw new OrderConflictError();
      }
      if (!isValidOrderTransition(order.status, input.toStatus)) {
        throw new OrderConflictError();
      }

      const now = new Date();
      let deductedAt = order.stockDeductedAt;
      let restoredAt = order.stockRestoredAt;
      if (input.toStatus === "CONFIRMED") {
        const fulfillmentBranch = await transaction.branch.findFirst({
          where: {
            id: input.fulfillmentBranchId,
            isActive: true,
            deletedAt: null,
          },
          select: { id: true },
        });
        if (!fulfillmentBranch) {
          throw new OrderConflictError();
        }

        for (const item of order.items) {
          const changed = await transaction.$executeRaw`
            UPDATE "StockLevel"
            SET "quantity" = "quantity" - ${item.quantity},
                "updatedAt" = ${now}
            WHERE "variantId" = ${item.variantId}::uuid
              AND "branchId" = ${fulfillmentBranch.id}::uuid
              AND "quantity" >= ${item.quantity}
          `;
          if (changed !== 1) {
            throw new OrderConflictError();
          }
          await transaction.stockMovement.create({
            data: {
              variantId: item.variantId,
              branchId: fulfillmentBranch.id,
              type: "SALE",
              quantity: item.quantity,
              reason: `Order ${order.publicCode} confirmed`,
              referenceType: "ORDER",
              referenceId: order.id,
              actorUserId: actor.id,
            },
          });
        }
        deductedAt = now;
      } else if (
        input.toStatus === "CANCELLED" &&
        order.stockDeductedAt &&
        !order.stockRestoredAt &&
        order.fulfillmentBranchId
      ) {
        for (const item of order.items) {
          await transaction.stockLevel.upsert({
            where: {
              variantId_branchId: {
                variantId: item.variantId,
                branchId: order.fulfillmentBranchId,
              },
            },
            create: {
              variantId: item.variantId,
              branchId: order.fulfillmentBranchId,
              quantity: item.quantity,
            },
            update: { quantity: { increment: item.quantity } },
          });
          await transaction.stockMovement.create({
            data: {
              variantId: item.variantId,
              branchId: order.fulfillmentBranchId,
              type: "RETURN",
              quantity: item.quantity,
              reason: `Order ${order.publicCode} cancelled before dispatch`,
              referenceType: "ORDER",
              referenceId: order.id,
              actorUserId: actor.id,
            },
          });
        }
        restoredAt = now;
      }

      const updated = await transaction.order.updateMany({
        where: {
          id: order.id,
          status: order.status,
          stockDeductedAt: order.stockDeductedAt,
          stockRestoredAt: order.stockRestoredAt,
        },
        data: {
          status: input.toStatus,
          fulfillmentBranchId:
            input.toStatus === "CONFIRMED"
              ? input.fulfillmentBranchId
              : order.fulfillmentBranchId,
          confirmedAt:
            input.toStatus === "CONFIRMED"
              ? now
              : order.confirmedAt,
          stockDeductedAt: deductedAt,
          stockRestoredAt: restoredAt,
        },
      });
      if (updated.count !== 1) {
        throw new OrderConflictError();
      }

      await transaction.orderStatusLog.create({
        data: {
          orderId: order.id,
          fromStatus: order.status,
          toStatus: input.toStatus,
          note: input.note ?? null,
          actorUserId: actor.id,
        },
      });
      await writeAuditLog(
        {
          actorUserId: actor.id,
          action: `orders.status.${input.toStatus.toLowerCase()}`,
          entityType: "Order",
          entityId: order.id,
          branchId: branchId ?? null,
          metadata: {
            fromStatus: order.status,
            toStatus: input.toStatus,
            stockDeducted: input.toStatus === "CONFIRMED",
            stockRestored: restoredAt !== order.stockRestoredAt,
          },
        },
        transaction,
      );

      return { id: order.id, status: input.toStatus };
    },
    { isolationLevel: "Serializable", maxWait: 5_000, timeout: 15_000 },
  );
}

export async function recordOrderCallAttempt(
  rawInput: unknown,
): Promise<void> {
  const schema = z
    .object({
      orderId: z.uuid(),
      result: z.enum(["ANSWERED", "NO_ANSWER", "BUSY", "CALLBACK"]),
      note: z.string().trim().max(500).optional(),
    })
    .strict();
  const input = schema.parse(rawInput);
  const actor = await requirePermission("manage", {
    type: "orders",
    branchId: (await prisma.order.findUnique({
      where: { id: input.orderId },
      select: { fulfillmentBranchId: true },
    }))?.fulfillmentBranchId,
  });

  await prisma.$transaction(async (transaction) => {
    const order = await transaction.order.findFirst({
      where: { id: input.orderId, deletedAt: null },
      select: { id: true, status: true, fulfillmentBranchId: true },
    });
    if (!order) {
      throw new OrderConflictError();
    }
    const branchId = order.fulfillmentBranchId ?? actor.primaryBranchId;
    if (!branchId) {
      throw new OrderConflictError();
    }
    requireBranchPermission(actor, "manage", "orders", branchId);
    await transaction.orderStatusLog.create({
      data: {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: order.status,
        note: `CALL_ATTEMPT:${input.result}${input.note ? `:${input.note}` : ""}`,
        actorUserId: actor.id,
      },
    });
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: "orders.call_attempt",
        entityType: "Order",
        entityId: order.id,
        branchId,
        metadata: { result: input.result },
      },
      transaction,
    );
  });
}

export async function addOrderNote(rawInput: unknown): Promise<void> {
  const schema = z
    .object({ orderId: z.uuid(), note: z.string().trim().min(1).max(1000) })
    .strict();
  const input = schema.parse(rawInput);
  const order = await prisma.order.findFirst({
    where: { id: input.orderId, deletedAt: null },
    select: { id: true, status: true, fulfillmentBranchId: true },
  });
  if (!order) {
    throw new OrderConflictError();
  }
  const actor = await requirePermission("manage", {
    type: "orders",
    branchId: order.fulfillmentBranchId,
  });
  await prisma.$transaction(async (transaction) => {
    await transaction.orderStatusLog.create({
      data: {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: order.status,
        note: `NOTE:${input.note}`,
        actorUserId: actor.id,
      },
    });
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: "orders.note.added",
        entityType: "Order",
        entityId: order.id,
        branchId: order.fulfillmentBranchId,
      },
      transaction,
    );
  });
}

export async function listOrders(rawInput: unknown) {
  const input = orderListSchema.parse(rawInput);
  const actor = await loadCurrentActor();
  if (!actor) {
    throw new AuthenticationRequiredError();
  }

  const branchId = actor.roleKey === "OWNER" ? undefined : actor.primaryBranchId;
  if (
    !can(actor, "read", {
      type: "orders",
      branchId: branchId ?? null,
    })
  ) {
    throw new PermissionDeniedError();
  }
  const canReadCustomer = can(actor, "customer.read", {
    type: "orders",
    branchId: branchId ?? null,
  });
  const rows = await prisma.order.findMany({
    where: {
      deletedAt: null,
      ...(input.status ? { status: input.status } : {}),
      ...(branchId
        ? {
            OR: [
              { fulfillmentBranchId: branchId },
              { fulfillmentBranchId: null, status: { in: ["NEW", "NO_ANSWER"] } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: input.limit,
    ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
    select: {
      id: true,
      publicCode: true,
      status: true,
      deliveryType: true,
      totalDzd: true,
      createdAt: true,
      ...(canReadCustomer
        ? { customerNameSnapshot: true, phoneSnapshot: true }
        : {}),
      fulfillmentBranchId: true,
    },
  });

  return rows.map((row) => ({
    id: row.id,
    publicCode: row.publicCode,
    status: row.status,
    deliveryType: row.deliveryType,
    totalDzd: row.totalDzd,
    createdAt: row.createdAt,
    customerName: canReadCustomer
      ? (row.customerNameSnapshot ?? "Customer")
      : "Customer",
    phone: canReadCustomer ? (row.phoneSnapshot ?? "••••••••") : "••••••••",
    fulfillmentBranchId: row.fulfillmentBranchId,
  }));
}

export async function getOrderDetail(orderId: string) {
  const id = z.uuid().parse(orderId);
  const actor = await loadCurrentActor();
  if (!actor) {
    throw new AuthenticationRequiredError();
  }
  const scope = await prisma.order.findFirst({
    where: { id, deletedAt: null },
    select: { fulfillmentBranchId: true, status: true },
  });
  if (!scope) {
    throw new OrderConflictError();
  }
  const crossBranch = actor.roleKey === "OWNER" || actor.permissions.includes("branches.cross_access");
  const branchId = scope.fulfillmentBranchId ?? (crossBranch ? null : actor.primaryBranchId);
  if (
    (!scope.fulfillmentBranchId && !crossBranch && !branchId) ||
    !can(actor, "read", { type: "orders", branchId }) ||
    (!scope.fulfillmentBranchId &&
      !["NEW", "NO_ANSWER"].includes(scope.status))
  ) {
    throw new OrderConflictError();
  }

  const customerPermission = can(actor, "customer.read", {
    type: "orders",
    branchId,
  });
  const order = await prisma.order.findFirst({
    where: {
      id,
      deletedAt: null,
      ...(scope.fulfillmentBranchId
        ? { fulfillmentBranchId: scope.fulfillmentBranchId }
        : {
            fulfillmentBranchId: null,
            status: { in: ["NEW", "NO_ANSWER"] },
          }),
    },
    select: {
      id: true,
      publicCode: true,
      status: true,
      deliveryType: true,
      totalDzd: true,
      createdAt: true,
      fulfillmentBranchId: true,
      stockDeductedAt: true,
      ...(customerPermission
        ? {
            customerNameSnapshot: true,
            phoneSnapshot: true,
            addressSnapshot: true,
          }
        : {}),
      items: {
        select: {
          skuSnapshot: true,
          productNameAr: true,
          productNameFr: true,
          sizeSnapshot: true,
          colorSnapshot: true,
          quantity: true,
          unitPriceDzd: true,
          lineTotalDzd: true,
        },
      },
      statusLogs: {
        orderBy: { createdAt: "asc" },
        select: {
          fromStatus: true,
          toStatus: true,
          note: true,
          createdAt: true,
        },
      },
    },
  });
  if (!order) {
    throw new OrderConflictError();
  }
  const canManage = can(actor, "manage", {
    type: "orders",
    branchId,
  });

  return {
    id: order.id,
    publicCode: order.publicCode,
    status: order.status,
    deliveryType: order.deliveryType,
    totalDzd: order.totalDzd,
    createdAt: order.createdAt,
    customer: customerPermission
      ? {
          name: order.customerNameSnapshot ?? "Customer",
          phone: order.phoneSnapshot ?? "••••••••",
          address: order.addressSnapshot ?? null,
        }
      : { name: "Customer", phone: "••••••••••", address: null },
    items: order.items,
    timeline: canManage
      ? order.statusLogs.map((event) => ({ ...event, note: event.note }))
      : order.statusLogs.map((event) => ({
          fromStatus: event.fromStatus,
          toStatus: event.toStatus,
          note: null,
          createdAt: event.createdAt,
        })),
    fulfillmentBranchId: order.fulfillmentBranchId,
    stockDeductedAt: order.stockDeductedAt,
    allowedActions: {
      confirm: can(actor, "confirm", { type: "orders", branchId }),
      cancel: can(actor, "cancel", { type: "orders", branchId }),
      prepare: can(actor, "prepare", { type: "orders", branchId }),
      manage: canManage,
    },
  };
}

export async function listPreparationOrders() {
  const actor = await loadCurrentActor();
  if (!actor) {
    throw new AuthenticationRequiredError();
  }
  const branchId = actor.roleKey === "OWNER" ? undefined : actor.primaryBranchId;
  if (
    !can(actor, "prepare", {
      type: "orders",
      branchId: branchId ?? null,
    })
  ) {
    throw new PermissionDeniedError();
  }
  return prisma.order.findMany({
    where: {
      deletedAt: null,
      status: { in: ["CONFIRMED", "PREPARING", "READY_TO_SHIP"] },
      ...(branchId ? { fulfillmentBranchId: branchId } : {}),
    },
    orderBy: { confirmedAt: "asc" },
    select: {
      id: true,
      publicCode: true,
      status: true,
      confirmedAt: true,
      items: {
        select: {
          skuSnapshot: true,
          productNameAr: true,
          sizeSnapshot: true,
          colorSnapshot: true,
          quantity: true,
        },
      },
    },
  });
}
