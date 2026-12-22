import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { hashPassword } from "@/lib/auth/password";
import { writeAuditLog } from "@/modules/audit/service";
import { can } from "@/modules/identity/permissions";
import {
  AuthenticationRequiredError,
  PermissionDeniedError,
  requirePermission,
  loadCurrentActor,
} from "@/modules/identity/service";
import { calculateCustomerRiskFlag } from "@/modules/admin/customer-risk";
export { calculateCustomerRiskFlag } from "@/modules/admin/customer-risk";

const createStaffSchema = z
  .object({
    email: z.email().max(254),
    password: z.string().min(12).max(128),
    fullName: z.string().trim().min(2).max(120),
    roleId: z.uuid(),
    primaryBranchId: z.uuid().nullable(),
  })
  .strict();

const updateStaffSchema = z
  .object({
    userId: z.uuid(),
    fullName: z.string().trim().min(2).max(120).optional(),
    roleId: z.uuid().optional(),
    primaryBranchId: z.uuid().nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 1);

function assertCanManageTarget(
  actor: NonNullable<Awaited<ReturnType<typeof loadCurrentActor>>>,
  targetBranchId: string | null,
): void {
  if (
    actor.roleKey !== "OWNER" &&
    (targetBranchId === null || targetBranchId !== actor.primaryBranchId)
  ) {
    throw new PermissionDeniedError();
  }
}

export async function listStaff() {
  const actor = await loadCurrentActor();
  if (!actor) {
    throw new AuthenticationRequiredError();
  }
  const branchId = actor.roleKey === "OWNER" ? undefined : actor.primaryBranchId;
  if (!can(actor, "manage", { type: "users", branchId: branchId ?? null })) {
    throw new PermissionDeniedError();
  }

  return prisma.user.findMany({
    where: {
      deletedAt: null,
      ...(branchId ? { primaryBranchId: branchId } : {}),
    },
    orderBy: { fullName: "asc" },
    select: {
      id: true,
      email: true,
      fullName: true,
      isActive: true,
      primaryBranchId: true,
      lastLoginAt: true,
      role: { select: { id: true, key: true, name: true } },
    },
  });
}

export async function createStaff(rawInput: unknown) {
  const input = createStaffSchema.parse(rawInput);
  const actor = await requirePermission("manage", {
    type: "users",
    branchId: input.primaryBranchId,
  });
  assertCanManageTarget(actor, input.primaryBranchId);
  const targetRole = await prisma.role.findUnique({
    where: { id: input.roleId },
    select: { key: true },
  });
  if (!targetRole || (targetRole.key === "OWNER" && actor.roleKey !== "OWNER")) {
    throw new PermissionDeniedError();
  }
  const passwordHash = await hashPassword(input.password);

  return prisma.$transaction(async (transaction) => {
    const user = await transaction.user.create({
      data: {
        email: input.email.trim().toLowerCase(),
        passwordHash,
        fullName: input.fullName.trim(),
        roleId: input.roleId,
        primaryBranchId: input.primaryBranchId,
        passwordChangedAt: new Date(),
      },
      select: { id: true, email: true, fullName: true },
    });
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: "users.created",
        entityType: "User",
        entityId: user.id,
        branchId: input.primaryBranchId,
        metadata: { roleKey: targetRole.key },
      },
      transaction,
    );
    return user;
  });
}

export async function updateStaff(rawInput: unknown) {
  const input = updateStaffSchema.parse(rawInput);
  const targetBefore = await prisma.user.findFirst({
    where: { id: input.userId, deletedAt: null },
    select: {
      id: true,
      role: { select: { key: true } },
      primaryBranchId: true,
    },
  });
  if (!targetBefore) {
    throw new Error("Staff account not found");
  }
  const targetBranchId =
    input.primaryBranchId === undefined
      ? targetBefore.primaryBranchId
      : input.primaryBranchId;
  const actor = await requirePermission("manage", {
    type: "users",
    branchId: targetBranchId,
  });
  assertCanManageTarget(actor, targetBefore.primaryBranchId);
  assertCanManageTarget(actor, targetBranchId);
  if (
    targetBefore.role.key === "OWNER" &&
    actor.roleKey !== "OWNER"
  ) {
    throw new PermissionDeniedError();
  }
  if (input.roleId) {
    const targetRole = await prisma.role.findUnique({
      where: { id: input.roleId },
      select: { key: true },
    });
    if (!targetRole || (targetRole.key === "OWNER" && actor.roleKey !== "OWNER")) {
      throw new PermissionDeniedError();
    }
  }

  return prisma.$transaction(async (transaction) => {
    if (input.isActive === false && targetBefore.role.key === "OWNER") {
      const activeOwnerCount = await transaction.user.count({
        where: {
          isActive: true,
          deletedAt: null,
          role: { key: "OWNER" },
        },
      });
      if (activeOwnerCount <= 1) {
        throw new Error("The last active owner cannot be disabled");
      }
    }

    const { userId, ...updates } = input;
    const user = await transaction.user.update({
      where: { id: userId },
      data: updates,
      select: { id: true, email: true, isActive: true },
    });
    if (
      input.isActive === false ||
      input.roleId !== undefined ||
      input.primaryBranchId !== undefined
    ) {
      await transaction.authSession.deleteMany({ where: { userId } });
    }
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: "users.updated",
        entityType: "User",
        entityId: user.id,
        branchId: targetBranchId,
        metadata: {
          roleChanged: input.roleId !== undefined,
          branchChanged: input.primaryBranchId !== undefined,
          deactivated: input.isActive === false,
        },
      },
      transaction,
    );
    return user;
  });
}

export async function listRoles() {
  const actor = await loadCurrentActor();
  if (
    !actor ||
    !can(actor, "manage", {
      type: "users",
      branchId: actor.roleKey === "OWNER" ? null : actor.primaryBranchId,
    })
  ) {
    throw new PermissionDeniedError();
  }
  return prisma.role.findMany({
    orderBy: { key: "asc" },
    select: {
      id: true,
      key: true,
      name: true,
      description: true,
      permissions: { select: { permission: { select: { key: true } } } },
    },
  });
}

const customerQuerySchema = z
  .object({
    branchId: z.uuid().optional(),
    search: z.string().trim().max(100).optional(),
    cursor: z.uuid().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();

export class CustomerNotFoundError extends Error {
  constructor() {
    super("Customer not found");
  }
}

export async function listCustomers(rawInput: unknown) {
  const input = customerQuerySchema.parse(rawInput);
  const actor = await loadCurrentActor();
  if (!actor) {
    throw new AuthenticationRequiredError();
  }
  const branchId =
    actor.roleKey === "OWNER"
      ? input.branchId
      : actor.primaryBranchId;
  if (!branchId || !can(actor, "read", { type: "customers", branchId })) {
    throw new PermissionDeniedError();
  }

  const canReadPhone = can(actor, "customer.read", {
    type: "orders",
    branchId,
  });
  if (input.search && !canReadPhone) {
    throw new PermissionDeniedError();
  }
  const customers = await prisma.customer.findMany({
    where: {
      deletedAt: null,
      orders: {
        some: {
          deletedAt: null,
          OR: [{ fulfillmentBranchId: branchId }, { pickupBranchId: branchId }],
        },
      },
      ...(input.search
        ? { fullName: { contains: input.search, mode: "insensitive" } }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: input.limit,
    ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
    select: {
      id: true,
      ...(canReadPhone ? { fullName: true, phoneE164: true } : {}),
      createdAt: true,
      orders: {
        where: {
          deletedAt: null,
          OR: [{ fulfillmentBranchId: branchId }, { pickupBranchId: branchId }],
        },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: { status: true, createdAt: true },
      },
    },
  });

  return customers.map((customer) => {
    return {
      id: customer.id,
      fullName: canReadPhone ? (customer.fullName ?? "Customer") : "Customer",
      phone: canReadPhone
        ? (customer.phoneE164 ?? "••••••••")
        : "••••••••",
      createdAt: customer.createdAt,
      orderCount: customer.orders.length,
      riskFlag: calculateCustomerRiskFlag(customer.orders),
      riskFlagAdvisory: true as const,
    };
  });
}

export async function getCustomerDetail(customerIdInput: unknown) {
  const customerId = z.uuid().parse(customerIdInput);
  const actor = await loadCurrentActor();
  if (!actor) {
    throw new AuthenticationRequiredError();
  }

  const scope = await prisma.customer.findFirst({
    where: { id: customerId, deletedAt: null },
    select: {
      orders: {
        where: { deletedAt: null },
        select: { fulfillmentBranchId: true, pickupBranchId: true },
      },
    },
  });
  if (!scope) {
    throw new CustomerNotFoundError();
  }

  const branchIds = [
    ...new Set(
      scope.orders
        .flatMap(({ fulfillmentBranchId, pickupBranchId }) => [
          fulfillmentBranchId,
          pickupBranchId,
        ])
        .filter((branchId): branchId is string => branchId !== null),
    ),
  ];
  const accessibleBranches =
    actor.roleKey === "OWNER"
      ? branchIds
      : branchIds.filter(
          (branchId) =>
            branchId === actor.primaryBranchId &&
            can(actor, "read", { type: "customers", branchId }),
        );
  if (accessibleBranches.length === 0) {
    throw new CustomerNotFoundError();
  }

  const canReadPhone = accessibleBranches.some((branchId) =>
    can(actor, "customer.read", { type: "orders", branchId }),
  );
  const customer = await prisma.customer.findFirst({
    where: {
      id: customerId,
      deletedAt: null,
      orders: {
        some: {
          deletedAt: null,
          OR: [
            { fulfillmentBranchId: { in: accessibleBranches } },
            { pickupBranchId: { in: accessibleBranches } },
          ],
        },
      },
    },
    select: {
      id: true,
      ...(canReadPhone
        ? { fullName: true, phoneE164: true, email: true }
        : {}),
      createdAt: true,
      orders: {
        where: {
          deletedAt: null,
          OR: [
            { fulfillmentBranchId: { in: accessibleBranches } },
            { pickupBranchId: { in: accessibleBranches } },
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          publicCode: true,
          status: true,
          totalDzd: true,
          createdAt: true,
        },
      },
      notes: canReadPhone
        ? {
            orderBy: { createdAt: "desc" as const },
            take: 20,
            select: { body: true, createdAt: true },
          }
        : false,
    },
  });
  if (!customer) {
    throw new CustomerNotFoundError();
  }

  return {
    ...customer,
    fullName: canReadPhone ? (customer.fullName ?? "Customer") : "Customer",
    phoneE164: canReadPhone ? (customer.phoneE164 ?? "••••••••") : "••••••••",
    email: canReadPhone ? (customer.email ?? null) : null,
  };
}

export async function listAuditEntries(rawInput: unknown) {
  const input = z
    .object({
      branchId: z.uuid().optional(),
      cursor: z.uuid().optional(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    })
    .strict()
    .parse(rawInput);
  const actor = await loadCurrentActor();
  if (!actor) {
    throw new AuthenticationRequiredError();
  }
  const branchId =
    actor.roleKey === "OWNER"
      ? input.branchId
      : actor.primaryBranchId;
  if (actor.roleKey !== "OWNER" && !branchId) {
    throw new PermissionDeniedError();
  }
  const canReadAudit =
    can(actor, "read", { type: "audit", branchId: branchId ?? null }) ||
    can(actor, "finance.read", { type: "audit", branchId: branchId ?? null });
  if (!canReadAudit) {
    throw new PermissionDeniedError();
  }

  return prisma.auditLog.findMany({
    where: branchId ? { branchId } : {},
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: input.limit,
    ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
    select: {
      id: true,
      action: true,
      entityType: true,
      entityId: true,
      branchId: true,
      metadata: true,
      requestId: true,
      createdAt: true,
      actor: { select: { fullName: true } },
    },
  });
}

export async function getDashboardMetrics() {
  const actor = await loadCurrentActor();
  if (!actor) {
    throw new AuthenticationRequiredError();
  }
  const branchId = actor.roleKey === "OWNER" ? undefined : actor.primaryBranchId;
  if (!can(actor, "read", { type: "orders", branchId: branchId ?? null })) {
    throw new PermissionDeniedError();
  }
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const orderWhere = {
    createdAt: { gte: start },
    deletedAt: null,
    ...(branchId ? { fulfillmentBranchId: branchId } : {}),
  };
  const [
    newOrders,
    pendingPreparation,
    orderCounts,
    bookedSales,
    receivedSettlements,
  ] = await Promise.all([
    prisma.order.count({
      where: {
        ...orderWhere,
        status: { in: ["NEW", "NO_ANSWER"] },
      },
    }),
    prisma.order.count({
      where: {
        ...orderWhere,
        status: { in: ["CONFIRMED", "PREPARING", "READY_TO_SHIP"] },
      },
    }),
    prisma.order.groupBy({
      by: ["status"],
      where: orderWhere,
      _count: { _all: true },
    }),
    prisma.order.aggregate({
      where: {
        ...orderWhere,
        status: {
          in: [
            "CONFIRMED",
            "PREPARING",
            "READY_TO_SHIP",
            "SHIPPED",
            "OUT_FOR_DELIVERY",
            "DELIVERED",
          ],
        },
      },
      _sum: { totalDzd: true },
    }),
    can(actor, "read", { type: "finance", branchId: branchId ?? null })
      ? prisma.codSettlement.aggregate({
          where: {
            receivedAt: { not: null, gte: start },
            shipments: {
              some: {
                order: {
                  deletedAt: null,
                  ...(branchId ? { fulfillmentBranchId: branchId } : {}),
                },
              },
            },
          },
          _sum: { receivedAmountDzd: true },
        })
      : Promise.resolve(null),
  ]);

  // Booked sales count confirmed, non-cancelled orders; collected revenue is only settled COD cash.
  return {
    newOrders,
    pendingPreparation,
    orderCounts: Object.fromEntries(
      orderCounts.map(({ status, _count }) => [status, _count._all]),
    ),
    bookedSalesDzd: bookedSales._sum.totalDzd ?? 0,
    collectedRevenueDzd:
      receivedSettlements?._sum.receivedAmountDzd ?? null,
  };
}
