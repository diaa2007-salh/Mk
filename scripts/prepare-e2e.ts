import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";

const connectionString = process.env.TEST_DATABASE_URL;
if (!connectionString || !new URL(connectionString).pathname.toLowerCase().includes("test")) {
  throw new Error("TEST_DATABASE_URL must point to an isolated database with 'test' in its name");
}

const pool = new Pool({ connectionString });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

async function main() {
  const wilaya = await prisma.wilaya.upsert({
    where: { code: "E2E-01" },
    create: {
      code: "E2E-01",
      nameAr: "ولاية اختبار",
      nameFr: "Wilaya test",
    },
    update: { nameAr: "ولاية اختبار", nameFr: "Wilaya test" },
    select: { id: true },
  });
  const commune = await prisma.commune.upsert({
    where: { code: "E2E-0101" },
    create: {
      code: "E2E-0101",
      wilayaId: wilaya.id,
      nameAr: "بلدية اختبار",
      nameFr: "Commune test",
    },
    update: {
      wilayaId: wilaya.id,
      nameAr: "بلدية اختبار",
      nameFr: "Commune test",
    },
    select: { id: true },
  });

  const branch = await prisma.branch.findFirstOrThrow({
    where: { code: "CHERAGA", isActive: true, deletedAt: null },
    select: { id: true },
  });
  await prisma.branch.upsert({
    where: { code: "BAB_HASSEN" },
    create: { code: "BAB_HASSEN", name: "Bab Hassen" },
    update: { name: "Bab Hassen", isActive: true, deletedAt: null },
  });
  const product = await prisma.product.findFirstOrThrow({
    where: { slug: "men-essential-shirt", isActive: true, deletedAt: null },
    select: { id: true },
  });
  const variant = await prisma.variant.findFirstOrThrow({
    where: {
      productId: product.id,
      sku: "MEN-SHIRT-BLK-M",
      isActive: true,
      deletedAt: null,
    },
    select: { id: true },
  });

  await prisma.stockLevel.upsert({
    where: {
      variantId_branchId: {
        variantId: variant.id,
        branchId: branch.id,
      },
    },
    create: { variantId: variant.id, branchId: branch.id, quantity: 20 },
    update: { quantity: 20 },
  });
  for (const [deliveryType, priceDzd] of [
    ["HOME", 700],
    ["STOP_DESK", 500],
  ] as const) {
    const existingRate = await prisma.shippingRate.findFirst({
      where: { wilayaId: wilaya.id, communeId: commune.id, deliveryType },
      select: { id: true },
    });
    if (existingRate) {
      await prisma.shippingRate.update({
        where: { id: existingRate.id },
        data: { priceDzd, isActive: true, deletedAt: null },
      });
    } else {
      await prisma.shippingRate.create({
        data: {
          wilayaId: wilaya.id,
          communeId: commune.id,
          deliveryType,
          priceDzd,
        },
      });
    }
  }

  console.info("Playwright test fixtures are ready.");
}

main()
  .catch((error: unknown) => {
    console.error(
      "Playwright fixture setup failed.",
      error instanceof Error ? error.message : "Unknown failure",
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
