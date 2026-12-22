import "server-only";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { writeAuditLog } from "@/modules/audit/service";
import { can } from "@/modules/identity/permissions";
import { loadCurrentActor, requirePermission } from "@/modules/identity/service";
import { PermissionDeniedError } from "@/modules/identity/service";
import { OrderConflictError } from "@/modules/orders/core";

const adjustmentSchema = z
  .object({
    variantId: z.uuid(),
    branchId: z.uuid(),
    delta: z.number().int().min(-100_000).max(100_000).refine((value) => value !== 0),
    reason: z.string().trim().min(3).max(300),
  })
  .strict();

const stocktakeSchema = z
  .object({
    branchId: z.uuid(),
    reason: z.string().trim().min(3).max(300),
    counts: z
      .array(
        z
          .object({
            variantId: z.uuid(),
            countedQuantity: z.number().int().min(0).max(1_000_000),
          })
          .strict(),
      )
      .min(1)
      .max(500),
  })
  .strict()
  .refine(
    ({ counts }) =>
      new Set(counts.map(({ variantId }) => variantId)).size === counts.length,
    { message: "Duplicate variants are not allowed" },
  );

const transferCreateSchema = z
  .object({
    fromBranchId: z.uuid(),
    toBranchId: z.uuid(),
    notes: z.string().trim().max(500).optional(),
    items: z
      .array(
        z
          .object({
            variantId: z.uuid(),
            quantity: z.number().int().min(1).max(100_000),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict()
  .refine(({ fromBranchId, toBranchId }) => fromBranchId !== toBranchId, {
    message: "Transfer branches must differ",
  });

const transferTransitionSchema = z
  .object({
    transferId: z.uuid(),
    action: z.enum(["DISPATCH", "RECEIVE", "CANCEL"]),
  })
  .strict();

function assertBranch(actor: NonNullable<Awaited<ReturnType<typeof loadCurrentActor>>>, branchId: string, action: string) {
  if (!can(actor, action, { type: "inventory", branchId })) {
    throw new PermissionDeniedError();
  }
}

export async function listBranchInventory(branchIdInput: unknown) {
  const branchId = z.uuid().parse(branchIdInput);
  await requirePermission("read", {
    type: "inventory",
    branchId,
  });
  return prisma.stockLevel.findMany({
    where: {
      branchId,
      variant: { deletedAt: null, product: { deletedAt: null } },
    },
    orderBy: { variant: { sku: "asc" } },
    select: {
      id: true,
      quantity: true,
      updatedAt: true,
      variant: {
        select: {
          id: true,
          sku: true,
          size: true,
          color: true,
          product: { select: { nameAr: true, nameFr: true } },
        },
      },
    },
  });
}

export async function listStockMovements(rawInput: unknown) {
  const querySchema = z
    .object({
      branchId: z.uuid(),
      cursor: z.uuid().optional(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    })
    .strict();
  const input = querySchema.parse(rawInput);
  await requirePermission("read", {
    type: "inventory",
    branchId: input.branchId,
  });
  return prisma.stockMovement.findMany({
    where: { branchId: input.branchId },
    orderBy: { createdAt: "desc" },
    take: input.limit,
    ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
    select: {
      id: true,
      type: true,
      quantity: true,
      reason: true,
      referenceType: true,
      referenceId: true,
      createdAt: true,
      variant: { select: { sku: true, size: true, color: true } },
    },
  });
}

export async function adjustStock(rawInput: unknown) {
  const input = adjustmentSchema.parse(rawInput);
  const actor = await requirePermission("adjust", {
    type: "inventory",
    branchId: input.branchId,
  });
  return prisma.$transaction(async (transaction) => {
    const branch = await transaction.branch.findFirst({
      where: { id: input.branchId, isActive: true, deletedAt: null },
      select: { id: true },
    });
    const variant = await transaction.variant.findFirst({
      where: { id: input.variantId, isActive: true, deletedAt: null },
      select: { id: true },
    });
    if (!branch || !variant) {
      throw new OrderConflictError();
    }

    if (input.delta > 0) {
      await transaction.stockLevel.upsert({
        where: {
          variantId_branchId: {
            variantId: input.variantId,
            branchId: input.branchId,
          },
        },
        create: {
          variantId: input.variantId,
          branchId: input.branchId,
          quantity: input.delta,
        },
        update: { quantity: { increment: input.delta } },
      });
    } else {
      const changed = await transaction.stockLevel.updateMany({
        where: {
          variantId: input.variantId,
          branchId: input.branchId,
          quantity: { gte: Math.abs(input.delta) },
        },
        data: { quantity: { decrement: Math.abs(input.delta) } },
      });
      if (changed.count !== 1) {
        throw new OrderConflictError();
      }
    }

    const movement = await transaction.stockMovement.create({
      data: {
        variantId: input.variantId,
        branchId: input.branchId,
        type: "ADJUSTMENT",
        quantity: Math.abs(input.delta),
        reason: `${input.delta > 0 ? "INCREASE" : "DECREASE"}: ${input.reason}`,
        referenceType: "MANUAL_ADJUSTMENT",
        actorUserId: actor.id,
      },
      select: { id: true },
    });
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: "inventory.adjusted",
        entityType: "StockLevel",
        entityId: movement.id,
        branchId: input.branchId,
        metadata: { delta: input.delta, reasonCode: "manual_adjustment" },
      },
      transaction,
    );
    return movement;
  });
}

export async function recordStocktake(rawInput: unknown) {
  const input = stocktakeSchema.parse(rawInput);
  const actor = await requirePermission("adjust", {
    type: "inventory",
    branchId: input.branchId,
  });
  return prisma.$transaction(async (transaction) => {
    for (const count of input.counts) {
      const current = await transaction.stockLevel.findUnique({
        where: {
          variantId_branchId: {
            variantId: count.variantId,
            branchId: input.branchId,
          },
        },
        select: { quantity: true },
      });
      const delta = count.countedQuantity - (current?.quantity ?? 0);
      if (delta === 0) {
        continue;
      }

      if (delta > 0) {
        await transaction.stockLevel.upsert({
          where: {
            variantId_branchId: {
              variantId: count.variantId,
              branchId: input.branchId,
            },
          },
          create: {
            variantId: count.variantId,
            branchId: input.branchId,
            quantity: delta,
          },
          update: { quantity: { increment: delta } },
        });
      } else {
        const changed = await transaction.stockLevel.updateMany({
          where: {
            variantId: count.variantId,
            branchId: input.branchId,
            quantity: { gte: Math.abs(delta) },
          },
          data: { quantity: { decrement: Math.abs(delta) } },
        });
        if (changed.count !== 1) {
          throw new OrderConflictError();
        }
      }

      const movement = await transaction.stockMovement.create({
        data: {
          variantId: count.variantId,
          branchId: input.branchId,
          type: "ADJUSTMENT",
          quantity: Math.abs(delta),
          reason: `STOCKTAKE_${delta > 0 ? "INCREASE" : "DECREASE"}: ${input.reason}`,
          referenceType: "STOCKTAKE",
          actorUserId: actor.id,
        },
        select: { id: true },
      });
      await writeAuditLog(
        {
          actorUserId: actor.id,
          action: "inventory.stocktake.adjusted",
          entityType: "StockLevel",
          entityId: movement.id,
          branchId: input.branchId,
          metadata: { delta, reasonCode: "stocktake" },
        },
        transaction,
      );
    }
    return { adjustedVariants: input.counts.length };
  });
}

export async function createStockTransfer(rawInput: unknown) {
  const input = transferCreateSchema.parse(rawInput);
  const actor = await requirePermission("transfer", {
    type: "inventory",
    branchId: input.fromBranchId,
  });
  assertBranch(actor, input.fromBranchId, "transfer");
  if (
    actor.roleKey !== "OWNER" &&
    !actor.permissions.includes("branches.cross_access") &&
    input.toBranchId !== actor.primaryBranchId
  ) {
    throw new PermissionDeniedError();
  }

  return prisma.$transaction(async (transaction) => {
    const [fromBranch, toBranch] = await Promise.all([
      transaction.branch.findFirst({
        where: { id: input.fromBranchId, isActive: true, deletedAt: null },
        select: { id: true },
      }),
      transaction.branch.findFirst({
        where: { id: input.toBranchId, isActive: true, deletedAt: null },
        select: { id: true },
      }),
    ]);
    if (!fromBranch || !toBranch) {
      throw new OrderConflictError();
    }
    const code = `TR-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 6).toUpperCase()}`;
    const transfer = await transaction.stockTransfer.create({
      data: {
        code,
        fromBranchId: input.fromBranchId,
        toBranchId: input.toBranchId,
        notes: input.notes,
        createdByUserId: actor.id,
        items: { create: input.items },
      },
      select: { id: true, code: true, status: true },
    });
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: "inventory.transfer.created",
        entityType: "StockTransfer",
        entityId: transfer.id,
        branchId: input.fromBranchId,
        metadata: {
          itemCount: input.items.length,
          toBranchCode: input.toBranchId,
        },
      },
      transaction,
    );
    return transfer;
  });
}

export async function transitionStockTransfer(rawInput: unknown) {
  const input = transferTransitionSchema.parse(rawInput);
  const transferScope = await prisma.stockTransfer.findFirst({
    where: { id: input.transferId, deletedAt: null },
    select: { fromBranchId: true, toBranchId: true, status: true },
  });
  if (!transferScope) {
    throw new OrderConflictError();
  }
  const permissionBranch =
    input.action === "RECEIVE"
      ? transferScope.toBranchId
      : transferScope.fromBranchId;
  const actor = await requirePermission("transfer", {
    type: "inventory",
    branchId: permissionBranch,
  });
  assertBranch(actor, permissionBranch, "transfer");

  return prisma.$transaction(async (transaction) => {
    const transfer = await transaction.stockTransfer.findFirst({
      where: { id: input.transferId, deletedAt: null },
      include: { items: true },
    });
    if (!transfer) {
      throw new OrderConflictError();
    }

    if (input.action === "DISPATCH" && transfer.status === "DRAFT") {
      const claimed = await transaction.stockTransfer.updateMany({
        where: { id: transfer.id, status: "DRAFT", deletedAt: null },
        data: { status: "IN_TRANSIT", dispatchedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw new OrderConflictError();
      }
      for (const item of transfer.items) {
        const changed = await transaction.stockLevel.updateMany({
          where: {
            variantId: item.variantId,
            branchId: transfer.fromBranchId,
            quantity: { gte: item.quantity },
          },
          data: { quantity: { decrement: item.quantity } },
        });
        if (changed.count !== 1) {
          throw new OrderConflictError();
        }
        await transaction.stockMovement.create({
          data: {
            variantId: item.variantId,
            branchId: transfer.fromBranchId,
            type: "TRANSFER_OUT",
            quantity: item.quantity,
            reason: `Transfer ${transfer.code} dispatched`,
            referenceType: "TRANSFER",
            referenceId: transfer.id,
            actorUserId: actor.id,
          },
        });
      }
    } else if (input.action === "RECEIVE" && transfer.status === "IN_TRANSIT") {
      if (
        actor.roleKey !== "OWNER" &&
        !actor.permissions.includes("branches.cross_access") &&
        transfer.toBranchId !== actor.primaryBranchId
      ) {
        throw new PermissionDeniedError();
      }
      const claimed = await transaction.stockTransfer.updateMany({
        where: { id: transfer.id, status: "IN_TRANSIT", deletedAt: null },
        data: { status: "RECEIVED", receivedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw new OrderConflictError();
      }
      for (const item of transfer.items) {
        await transaction.stockLevel.upsert({
          where: {
            variantId_branchId: {
              variantId: item.variantId,
              branchId: transfer.toBranchId,
            },
          },
          create: {
            variantId: item.variantId,
            branchId: transfer.toBranchId,
            quantity: item.quantity,
          },
          update: { quantity: { increment: item.quantity } },
        });
        await transaction.stockMovement.create({
          data: {
            variantId: item.variantId,
            branchId: transfer.toBranchId,
            type: "TRANSFER_IN",
            quantity: item.quantity,
            reason: `Transfer ${transfer.code} received`,
            referenceType: "TRANSFER",
            referenceId: transfer.id,
            actorUserId: actor.id,
          },
        });
      }
    } else if (input.action === "CANCEL" && transfer.status === "DRAFT") {
      await transaction.stockTransfer.update({
        where: { id: transfer.id },
        data: { status: "CANCELLED" },
      });
    } else {
      throw new OrderConflictError();
    }

    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: `inventory.transfer.${input.action.toLowerCase()}`,
        entityType: "StockTransfer",
        entityId: transfer.id,
        branchId: transfer.fromBranchId,
        metadata: { fromStatus: transfer.status },
      },
      transaction,
    );
    return { id: transfer.id, action: input.action };
  });
}

export async function listBranches() {
  const actor = await loadCurrentActor();
  if (!actor || !can(actor, "read", { type: "catalog", branchId: null })) {
    throw new PermissionDeniedError();
  }
  return prisma.branch.findMany({
    where: { isActive: true, deletedAt: null },
    orderBy: { name: "asc" },
    select: { id: true, code: true, name: true, address: true },
  });
}
