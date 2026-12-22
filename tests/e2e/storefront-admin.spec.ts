import { randomInt, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";

const connectionString = process.env.TEST_DATABASE_URL;
if (!connectionString) {
  throw new Error("TEST_DATABASE_URL is required for Playwright tests.");
}

const pool = new Pool({ connectionString });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
let fixture: {
  variantId: string;
  branchId: string;
  wilayaId: string;
  communeId: string;
  pickupBranchIds: string[];
};

test.beforeAll(async () => {
  const [variant, branch, otherBranch, wilaya] = await Promise.all([
    prisma.variant.findFirstOrThrow({
      where: { sku: "MEN-SHIRT-BLK-M", deletedAt: null },
      select: { id: true },
    }),
    prisma.branch.findFirstOrThrow({
      where: { code: "CHERAGA", isActive: true },
      select: { id: true },
    }),
    prisma.branch.findFirstOrThrow({
      where: { code: "BAB_HASSEN", isActive: true },
      select: { id: true },
    }),
    prisma.wilaya.findUniqueOrThrow({
      where: { code: "E2E-01" },
      select: { id: true },
    }),
  ]);
  const commune = await prisma.commune.findUniqueOrThrow({
    where: { code: "E2E-0101" },
    select: { id: true },
  });
  fixture = {
    variantId: variant.id,
    branchId: branch.id,
    wilayaId: wilaya.id,
    communeId: commune.id,
    pickupBranchIds: [branch.id, otherBranch.id],
  };
});

test.afterAll(async () => {
  await prisma.$disconnect();
  await pool.end();
});

test("admin and customer APIs are unreachable without a session", async ({
  page,
  request,
}) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/api\/auth\/signin|login/);
  const [customers, audit, order] = await Promise.all([
    request.get("/api/admin/customers"),
    request.get("/api/admin/audit"),
    request.get("/api/admin/orders/00000000-0000-4000-8000-000000000000"),
  ]);
  expect(customers.status()).toBe(401);
  expect(audit.status()).toBe(401);
  expect(order.status()).toBe(401);
});

function phoneNumber() {
  return `077${String(randomInt(0, 10_000_000)).padStart(7, "0")}`;
}

function checkoutPayload(phone: string) {
  return {
    customerName: "Playwright Customer",
    phone,
    items: [{ variantId: fixture.variantId, quantity: 1 }],
    deliveryType: "HOME",
    wilayaId: fixture.wilayaId,
    communeId: fixture.communeId,
    address: "Test address for checkout",
    idempotencyKey: randomUUID() + randomUUID(),
    website: "",
  };
}

test("mobile checkout submits server-priced cart and confirms the order", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/ar/collections/men");
  await page.locator('[data-testid="product-card"] a').first().click();
  const sizeSelect = page.locator('[data-testid="product-size"]');
  await sizeSelect.selectOption({ index: 1 });
  await page.getByTestId("add-to-cart").click();
  await page.getByTestId("cart-link").click();
  await page.getByTestId("checkout-link").click();

  await page.locator('[name="customerName"]').fill("Playwright Customer");
  await page.locator('[name="phone"]').fill(phoneNumber());
  await page.locator('[name="deliveryType"][value="HOME"]').check();
  await page.locator('[name="wilayaId"]').selectOption(fixture.wilayaId);
  await page.locator('[name="communeId"]').selectOption(fixture.communeId);
  await page.locator('[name="address"]').fill("Test address for checkout");
  await page.getByTestId("place-order").click();

  await expect(page.getByTestId("confirmation-code")).toHaveText(/[A-F0-9]{10,}/);
  await expect(page).toHaveURL(/\/ar\/confirmation/);
});

test("STOP_DESK checkout completes on a mobile Instagram-like viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/ar/collections/men");
  await page.locator('[data-testid="product-card"] a').first().click();
  await page.locator('[data-testid="product-size"]').selectOption({ index: 1 });
  await page.getByTestId("add-to-cart").click();
  await page.getByTestId("cart-link").click();
  await page.getByTestId("checkout-link").click();
  await page.locator('[name="customerName"]').fill("Stop Desk Customer");
  await page.locator('[name="phone"]').fill(phoneNumber());
  await page.locator('[name="deliveryType"][value="STOP_DESK"]').check();
  await page.locator('[name="wilayaId"]').selectOption(fixture.wilayaId);
  await page.locator('[name="communeId"]').selectOption(fixture.communeId);
  await page.getByTestId("place-order").click();
  await expect(page.getByTestId("confirmation-code")).toHaveText(/[A-F0-9]{10,}/);
});

for (const [index, branchName] of ["Cheraga", "Bab Hassen"].entries()) {
  test(`PICKUP checkout completes at ${branchName}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/ar/collections/men");
    await page.locator('[data-testid="product-card"] a').first().click();
    await page.locator('[data-testid="product-size"]').selectOption({ index: 1 });
    await page.getByTestId("add-to-cart").click();
    await page.getByTestId("cart-link").click();
    await page.getByTestId("checkout-link").click();
    await page.locator('[name="customerName"]').fill(`${branchName} Pickup`);
    await page.locator('[name="phone"]').fill(phoneNumber());
    await page.locator('[name="deliveryType"][value="PICKUP"]').check();
    await page.locator('[name="pickupBranchId"]').selectOption(
      fixture.pickupBranchIds[index],
    );
    await page.getByTestId("place-order").click();
    await expect(page.getByTestId("confirmation-code")).toHaveText(/[A-F0-9]{10,}/);
  });
}

test("admin signs in and confirms an order with branch stock deduction", async ({
  page,
  request,
}) => {
  const phone = phoneNumber();
  const response = await request.post("/api/checkout", {
    headers: { origin: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000" },
    data: checkoutPayload(phone),
  });
  const checkoutText = await response.text();
  expect(response.status(), checkoutText).toBe(201);
  const checkout = JSON.parse(checkoutText);
  const order = await prisma.order.findUniqueOrThrow({
    where: { publicCode: checkout.order.publicCode },
    select: { id: true },
  });

  await page.goto("/login");
  await page.getByLabel("Email").fill(process.env.SEED_OWNER_EMAIL ?? "");
  await page.getByLabel("Password").fill(process.env.SEED_OWNER_PASSWORD ?? "");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/admin/);
  await page.goto(`/admin/orders/${order.id}`);
  await expect(page.locator("body")).not.toContainText("Access denied");
  await expect(page.locator("body")).toContainText("Order actions");
  await page.locator('[name="toStatus"]').selectOption("CONFIRMED");
  await page.locator('[name="fulfillmentBranchId"]').selectOption(fixture.branchId);
  await page.getByTestId("confirm-order").click();
  await expect(page.getByTestId("order-status")).toContainText("CONFIRMED");

  const confirmed = await prisma.order.findUniqueOrThrow({
    where: { id: order.id },
    select: { status: true, stockDeductedAt: true },
  });
  expect(confirmed.status).toBe("CONFIRMED");
  expect(confirmed.stockDeductedAt).not.toBeNull();
});
