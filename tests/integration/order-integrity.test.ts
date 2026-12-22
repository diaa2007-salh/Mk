import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PermissionKey } from "@/modules/identity/role-policy";

const mocks = vi.hoisted(() => ({
  actor: {
    id: "00000000-0000-4000-8000-000000000001",
    roleKey: "OWNER",
    primaryBranchId: null as string | null,
    permissions: [
      "orders.read",
      "orders.manage",
      "orders.confirm",
      "orders.cancel",
      "orders.prepare",
      "orders.customer.read",
      "customers.read",
      "customers.manage",
      "inventory.read",
      "inventory.adjust",
      "inventory.transfer",
      "shipping.manage",
      "catalog.read",
      "catalog.manage",
      "finance.read",
      "finance.manage",
      "branches.cross_access",
      "users.manage",
      "audit.read",
    ] as PermissionKey[],
    overrides: [],
  },
}));

vi.mock("@/modules/identity/service", async () => {
  const { can } = await import("@/modules/identity/permissions");
  class MockPermissionDeniedError extends Error {
    constructor() {
      super("Permission denied");
    }
  }
  return {
    PermissionDeniedError: MockPermissionDeniedError,
    loadCurrentActor: vi.fn(async () => mocks.actor),
    requirePermission: vi.fn(async (action: string, resource: { type: string; branchId?: string | null }) => {
      if (!can(mocks.actor, action, resource)) {
        throw new MockPermissionDeniedError();
      }
      return mocks.actor;
    }),
  };
});

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const integrationDescribe = testDatabaseUrl ? describe : describe.skip;

if (testDatabaseUrl) {
  const parsedUrl = new URL(testDatabaseUrl);
  if (!parsedUrl.pathname.toLowerCase().includes("test")) {
    throw new Error("TEST_DATABASE_URL must point to an isolated database with 'test' in its name");
  }
  process.env.DATABASE_URL = testDatabaseUrl;
  process.env.AUTH_SECRET = "integration-only-secret-with-at-least-32-characters";
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
}

integrationDescribe("PostgreSQL order integrity", () => {
  let prisma: typeof import("@/lib/db/prisma").prisma;
  let orders: typeof import("@/modules/orders/service");
  let admin: typeof import("@/modules/admin/service");
  let inventory: typeof import("@/modules/inventory/service");
  let branchId: string;
  let otherBranchId: string;
  let wilayaId: string;
  let communeId: string;
  let variantId: string;
  let couponId: string;

  beforeAll(async () => {
    ({ prisma } = await import("@/lib/db/prisma"));
    orders = await import("@/modules/orders/service");
    admin = await import("@/modules/admin/service");
    inventory = await import("@/modules/inventory/service");
  });

  beforeEach(async () => {
    await prisma.$executeRaw`
      TRUNCATE TABLE
        "WebhookEvent", "RateLimitRecord", "FeatureFlag", "StoreSettings",
        "AuditLog", "AuthSession", "UserPermissionOverride", "RolePermission",
        "Permission", "Role", "User", "LandingPage", "AdAccountSpend",
        "Expense", "CodSettlement", "Shipment", "DeliveryProvider",
        "ShippingRate", "OrderStatusLog", "OrderItem", "Order", "Coupon",
        "CustomerNote", "Customer", "PurchaseOrderItem", "PurchaseOrder",
        "Supplier", "StockTransferItem", "StockTransfer", "StockMovement",
        "StockLevel", "Variant", "ProductImage", "Product", "Category",
        "Branch", "Commune", "Wilaya"
      CASCADE
    `;

    const wilaya = await prisma.wilaya.create({
      data: { code: "TEST-01", nameAr: "ولاية اختبار", nameFr: "Wilaya test" },
      select: { id: true },
    });
    const commune = await prisma.commune.create({
      data: {
        code: "TEST-0101",
        wilayaId: wilaya.id,
        nameAr: "بلدية اختبار",
        nameFr: "Commune test",
      },
      select: { id: true },
    });
    const [branch, otherBranch] = await Promise.all([
      prisma.branch.create({
        data: { code: "TEST-A", name: "Test branch A" },
        select: { id: true },
      }),
      prisma.branch.create({
        data: { code: "TEST-B", name: "Test branch B" },
        select: { id: true },
      }),
    ]);
    const role = await prisma.role.create({
      data: { key: "OWNER", name: "Owner", isSystem: true },
      select: { id: true },
    });
    await prisma.user.create({
      data: {
        id: mocks.actor.id,
        email: "integration-owner@mk.test",
        passwordHash: "$argon2id$integration-only",
        fullName: "Integration Owner",
        roleId: role.id,
        primaryBranchId: branch.id,
      },
    });
    const category = await prisma.category.create({
      data: { slug: "test-category", nameAr: "اختبار", nameFr: "Test" },
      select: { id: true },
    });
    const product = await prisma.product.create({
      data: {
        slug: "test-product",
        nameAr: "منتج اختبار",
        nameFr: "Produit test",
        categoryId: category.id,
      },
      select: { id: true },
    });
    const variant = await prisma.variant.create({
      data: {
        productId: product.id,
        sku: "TEST-SKU",
        size: "M",
        color: "Black",
        priceDzd: 4_500,
        costDzd: 2_500,
      },
      select: { id: true },
    });
    await prisma.stockLevel.createMany({
      data: [
        { variantId: variant.id, branchId: branch.id, quantity: 10 },
        { variantId: variant.id, branchId: otherBranch.id, quantity: 10 },
      ],
    });
    await prisma.shippingRate.createMany({
      data: [
        {
          wilayaId: wilaya.id,
          communeId: commune.id,
          deliveryType: "HOME",
          priceDzd: 700,
        },
        {
          wilayaId: wilaya.id,
          communeId: commune.id,
          deliveryType: "STOP_DESK",
          priceDzd: 500,
        },
      ],
    });
    const coupon = await prisma.coupon.create({
      data: {
        code: "TEST10",
        discountType: "PERCENT",
        discountValue: 10,
        usageLimit: 1,
      },
      select: { id: true },
    });

    branchId = branch.id;
    otherBranchId = otherBranch.id;
    wilayaId = wilaya.id;
    communeId = commune.id;
    variantId = variant.id;
    couponId = coupon.id;
    mocks.actor.primaryBranchId = branchId;
    mocks.actor.roleKey = "OWNER";
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  function checkoutInput(overrides: Record<string, unknown> = {}) {
    return {
      customerName: "Test Customer",
      phone: `077${String(Math.floor(Math.random() * 1_000_000_000)).padStart(7, "0").slice(0, 7)}`,
      items: [{ variantId, quantity: 1 }],
      deliveryType: "HOME",
      wilayaId,
      communeId,
      address: "Test address, Algiers",
      idempotencyKey: crypto.randomUUID() + crypto.randomUUID(),
      ...overrides,
    };
  }

  async function submit(overrides: Record<string, unknown> = {}) {
    return orders.submitCheckout(checkoutInput(overrides), "127.0.0.1");
  }

  it("rejects client price tampering and strict-schema extras", async () => {
    await expect(
      orders.submitCheckout(
        checkoutInput({ items: [{ variantId, quantity: 1, priceDzd: 1 }] }),
        "127.0.0.1",
      ),
    ).rejects.toThrow();
    await expect(
      orders.submitCheckout(
        checkoutInput({ totalDzd: 1 }),
        "127.0.0.1",
      ),
    ).rejects.toThrow();
    expect(await prisma.order.count()).toBe(0);
  });

  it("calculates price on the server and safely replays idempotent submissions", async () => {
    const input = checkoutInput();
    const first = await orders.submitCheckout(input, "127.0.0.1");
    const replay = await orders.submitCheckout(input, "127.0.0.1");

    expect(first.order.totalDzd).toBe(5_200);
    expect(replay.replayed).toBe(true);
    expect(replay.order.publicCode).toBe(first.order.publicCode);
    expect(await prisma.order.count()).toBe(1);
    await expect(
      orders.submitCheckout(
        { ...input, items: [{ variantId, quantity: 2 }] },
        "127.0.0.1",
      ),
    ).rejects.toThrow();
  });

  it("flags a same-phone duplicate inside the review window rather than silently dropping it", async () => {
    const input = checkoutInput();
    await orders.submitCheckout(input, "127.0.0.1");
    await expect(
      orders.submitCheckout(
        { ...input, idempotencyKey: crypto.randomUUID() + crypto.randomUUID() },
        "127.0.0.2",
      ),
    ).rejects.toThrow("A similar recent order needs review");
    expect(await prisma.order.count()).toBe(1);
  });

  it("prevents concurrent coupon use beyond its limit", async () => {
    const attempts = await Promise.allSettled([
      submit({ couponCode: "TEST10", phone: "0771111111" }),
      submit({ couponCode: "TEST10", phone: "0662222222" }),
    ]);
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.coupon.findUniqueOrThrow({ where: { id: couponId } }).then(({ usageCount }) => usageCount)).toBe(1);
    expect(await prisma.order.count()).toBe(1);
  });

  it("allows exactly one confirmation of the last available unit", async () => {
    await prisma.stockLevel.updateMany({
      where: { branchId: branchId },
      data: { quantity: 1 },
    });
    const [first, second] = await Promise.all([
      submit({ phone: "0773111111" }),
      submit({ phone: "0663222222" }),
    ]);
    const results = await Promise.allSettled([
      orders.transitionOrder({
        orderId: (
          await prisma.order.findUniqueOrThrow({
            where: { publicCode: first.order.publicCode },
            select: { id: true },
          })
        ).id,
        toStatus: "CONFIRMED",
        fulfillmentBranchId: branchId,
      }),
      orders.transitionOrder({
        orderId: (
          await prisma.order.findUniqueOrThrow({
            where: { publicCode: second.order.publicCode },
            select: { id: true },
          })
        ).id,
        toStatus: "CONFIRMED",
        fulfillmentBranchId: branchId,
      }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(
      await prisma.stockLevel
        .findUniqueOrThrow({
          where: { variantId_branchId: { variantId, branchId } },
        })
        .then(({ quantity }) => quantity),
    ).toBe(0);
    expect(
      await prisma.stockMovement.count({ where: { type: "SALE", branchId } }),
    ).toBe(1);
  });

  it("allows only one concurrent manual decrement of the last unit", async () => {
    await prisma.stockLevel.update({
      where: { variantId_branchId: { variantId, branchId } },
      data: { quantity: 1 },
    });

    const attempts = await Promise.allSettled([
      inventory.adjustStock({
        variantId,
        branchId,
        delta: -1,
        reason: "Concurrent test adjustment A",
      }),
      inventory.adjustStock({
        variantId,
        branchId,
        delta: -1,
        reason: "Concurrent test adjustment B",
      }),
    ]);

    expect(attempts.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(
      await prisma.stockLevel
        .findUniqueOrThrow({
          where: { variantId_branchId: { variantId, branchId } },
        })
        .then(({ quantity }) => quantity),
    ).toBe(0);
    expect(
      await prisma.stockMovement.count({
        where: { variantId, branchId, type: "ADJUSTMENT" },
      }),
    ).toBe(1);
  });

  it("keeps transfer stock and movement ledger synchronized across dispatch and receipt", async () => {
    const transfer = await inventory.createStockTransfer({
      fromBranchId: branchId,
      toBranchId: otherBranchId,
      items: [{ variantId, quantity: 3 }],
    });

    await inventory.transitionStockTransfer({
      transferId: transfer.id,
      action: "DISPATCH",
    });
    expect(
      await prisma.stockLevel
        .findUniqueOrThrow({
          where: { variantId_branchId: { variantId, branchId } },
        })
        .then(({ quantity }) => quantity),
    ).toBe(7);
    expect(
      await prisma.stockLevel
        .findUniqueOrThrow({
          where: { variantId_branchId: { variantId, branchId: otherBranchId } },
        })
        .then(({ quantity }) => quantity),
    ).toBe(10);

    await inventory.transitionStockTransfer({
      transferId: transfer.id,
      action: "RECEIVE",
    });
    expect(
      await prisma.stockLevel
        .findUniqueOrThrow({
          where: { variantId_branchId: { variantId, branchId: otherBranchId } },
        })
        .then(({ quantity }) => quantity),
    ).toBe(13);
    const movements = await prisma.stockMovement.findMany({
      where: { referenceId: transfer.id },
      select: { type: true, branchId: true, quantity: true },
    });
    expect(movements).toHaveLength(2);
    expect(movements).toEqual(
      expect.arrayContaining([
        { type: "TRANSFER_IN", branchId: otherBranchId, quantity: 3 },
        { type: "TRANSFER_OUT", branchId, quantity: 3 },
      ]),
    );
    await expect(
      inventory.transitionStockTransfer({
        transferId: transfer.id,
        action: "RECEIVE",
      }),
    ).rejects.toThrow();
  });

  it("dispatches a stock transfer at most once under concurrent requests", async () => {
    const transfer = await inventory.createStockTransfer({
      fromBranchId: branchId,
      toBranchId: otherBranchId,
      items: [{ variantId, quantity: 2 }],
    });

    const attempts = await Promise.allSettled([
      inventory.transitionStockTransfer({
        transferId: transfer.id,
        action: "DISPATCH",
      }),
      inventory.transitionStockTransfer({
        transferId: transfer.id,
        action: "DISPATCH",
      }),
    ]);

    expect(attempts.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(
      await prisma.stockLevel
        .findUniqueOrThrow({
          where: { variantId_branchId: { variantId, branchId } },
        })
        .then(({ quantity }) => quantity),
    ).toBe(8);
    expect(
      await prisma.stockMovement.count({
        where: { referenceId: transfer.id, type: "TRANSFER_OUT" },
      }),
    ).toBe(1);
  });

  it("enforces inventory role and branch scope through service authorization", async () => {
    const previousActor = {
      ...mocks.actor,
      permissions: [...mocks.actor.permissions],
    };
    mocks.actor.roleKey = "WAREHOUSE";
    mocks.actor.permissions = [
      "inventory.read",
      "inventory.transfer",
    ] as PermissionKey[];
    mocks.actor.primaryBranchId = branchId;

    try {
      await expect(inventory.listBranchInventory(otherBranchId)).rejects.toThrow(
        "Permission denied",
      );
      await expect(
        inventory.adjustStock({
          variantId,
          branchId,
          delta: 1,
          reason: "Unauthorized stock adjustment",
        }),
      ).rejects.toThrow("Permission denied");
      await expect(
        inventory.createStockTransfer({
          fromBranchId: branchId,
          toBranchId: otherBranchId,
          items: [{ variantId, quantity: 1 }],
        }),
      ).rejects.toThrow("Permission denied");
    } finally {
      mocks.actor.roleKey = previousActor.roleKey;
      mocks.actor.permissions = previousActor.permissions;
      mocks.actor.primaryBranchId = previousActor.primaryBranchId;
    }
  });

  it("rejects invalid status transitions and restores cancelled confirmed stock once", async () => {
    const submitted = await submit({ phone: "0774111111" });
    const order = await prisma.order.findUniqueOrThrow({
      where: { publicCode: submitted.order.publicCode },
      select: { id: true },
    });
    await expect(
      orders.transitionOrder({
        orderId: order.id,
        toStatus: "DELIVERED",
      }),
    ).rejects.toThrow();

    await orders.transitionOrder({
      orderId: order.id,
      toStatus: "CONFIRMED",
      fulfillmentBranchId: branchId,
    });
    const afterConfirmation = await prisma.stockLevel.findUniqueOrThrow({
      where: { variantId_branchId: { variantId, branchId } },
    });
    expect(afterConfirmation.quantity).toBe(9);

    await orders.transitionOrder({ orderId: order.id, toStatus: "CANCELLED" });
    expect(
      await prisma.stockLevel
        .findUniqueOrThrow({
          where: { variantId_branchId: { variantId, branchId } },
        })
        .then(({ quantity }) => quantity),
    ).toBe(10);
    await expect(
      orders.transitionOrder({ orderId: order.id, toStatus: "CANCELLED" }),
    ).rejects.toThrow();
    expect(
      await prisma.stockMovement.count({
        where: { branchId, type: "RETURN", referenceId: order.id },
      }),
    ).toBe(1);
  });

  it("prevents cross-branch order and customer IDOR", async () => {
    const previousActor = { ...mocks.actor, permissions: [...mocks.actor.permissions] };
    mocks.actor.roleKey = "SALES";
    mocks.actor.permissions = [
      "orders.read",
      "orders.manage",
      "orders.confirm",
      "orders.cancel",
      "orders.prepare",
      "orders.customer.read",
      "customers.read",
      "customers.manage",
    ];
    mocks.actor.primaryBranchId = branchId;
    try {
    const submitted = await submit({ phone: "0775111111" });
    const order = await prisma.order.findUniqueOrThrow({
      where: { publicCode: submitted.order.publicCode },
      select: { id: true, customerId: true },
    });
    await prisma.order.update({
      where: { id: order.id },
      data: { fulfillmentBranchId: otherBranchId },
    });
    await expect(orders.getOrderDetail(order.id)).rejects.toThrow();
    await expect(admin.getCustomerDetail(order.customerId)).rejects.toThrow();
    } finally {
      mocks.actor.roleKey = previousActor.roleKey;
      mocks.actor.permissions = previousActor.permissions;
      mocks.actor.primaryBranchId = previousActor.primaryBranchId;
    }
  });

  it("returns identical not-found results for tracking enumeration and throttles attempts", async () => {
    const submitted = await submit({ phone: "0776111111" });
    const order = await prisma.order.findUniqueOrThrow({
      where: { publicCode: submitted.order.publicCode },
      select: { publicCode: true },
    });
    const mismatch = await orders.lookupPublicTracking(
      { publicCode: order.publicCode, phone: "0662222222" },
      "198.51.100.40",
    );
    const absent = await orders.lookupPublicTracking(
      { publicCode: "A1B2C3D4E5F6A7", phone: "0662222222" },
      "198.51.100.40",
    );
    expect(mismatch).toBeNull();
    expect(absent).toBeNull();

    const attempts = await Promise.allSettled(
      Array.from({ length: 31 }, () =>
        orders.lookupPublicTracking(
          { publicCode: "A1B2C3D4E5F6A7", phone: "0662222222" },
          "198.51.100.41",
        ),
      ),
    );
    expect(attempts.some((attempt) => attempt.status === "rejected")).toBe(true);
  });
});
