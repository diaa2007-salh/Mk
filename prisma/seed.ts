import "dotenv/config";

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "@prisma/client";
import { Pool } from "pg";
import { z } from "zod";
import { parseEnvironment } from "../src/lib/env";
import { hashPassword } from "../src/lib/auth/password";
import { ROLE_KEYS, ROLE_PERMISSIONS } from "../src/modules/identity/role-policy";
import {
  AdministrativeAreaDatasetSchema,
  type AdministrativeAreaDataset,
} from "./seed-data/algeria/schema";
import { diffAdministrativeAreas } from "./seed-data/algeria/diff";

const env = parseEnvironment(process.env);
const ownerSeedSchema = z
  .object({
    SEED_OWNER_EMAIL: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.email().optional(),
    ),
    SEED_OWNER_PASSWORD: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.string().min(12).max(128).optional(),
    ),
  })
  .refine(
    ({ SEED_OWNER_EMAIL, SEED_OWNER_PASSWORD }) =>
      Boolean(SEED_OWNER_EMAIL) === Boolean(SEED_OWNER_PASSWORD),
    "SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD must be set together",
  );
const ownerSeed = ownerSeedSchema.parse(process.env);

const pool = new Pool({ connectionString: env.DATABASE_URL });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

const branches = [
  { code: "CHERAGA", name: "Cheraga" },
  { code: "BAB_HASSEN", name: "Bab Hassen" },
] as const;

const catalog = [
  {
    categorySlug: "men",
    categoryAr: "رجالي",
    categoryFr: "Homme",
    productSlug: "men-essential-shirt",
    productNameAr: "قميص يومي رجالي",
    productNameFr: "Chemise quotidienne homme",
    descriptionAr: "قميص رجالي أساسي للاستخدام اليومي.",
    descriptionFr: "Une chemise homme essentielle pour tous les jours.",
    skuPrefix: "MEN-SHIRT",
    sizes: ["S", "M", "L"],
    colors: [
      { code: "BLK", name: "Black" },
      { code: "IVY", name: "Ivory" },
    ],
    priceDzd: 4500,
    costDzd: 2500,
  },
  {
    categorySlug: "kids",
    categoryAr: "أطفال",
    categoryFr: "Enfant",
    productSlug: "kids-cotton-set",
    productNameAr: "طقم قطني للأطفال",
    productNameFr: "Ensemble en coton enfant",
    descriptionAr: "طقم قطني ناعم للأطفال.",
    descriptionFr: "Un ensemble doux en coton pour enfant.",
    skuPrefix: "KIDS-SET",
    sizes: ["4Y", "6Y", "8Y"],
    colors: [
      { code: "NVY", name: "Navy" },
      { code: "SND", name: "Sand" },
    ],
    priceDzd: 3200,
    costDzd: 1800,
  },
] as const;

async function loadAdministrativeAreaDataset(): Promise<{
  dataset: AdministrativeAreaDataset;
  fileHash: string;
}> {
  const filePath = resolve(
    process.cwd(),
    "prisma/seed-data/algeria/wilayas-communes.json",
  );
  const file = await readFile(filePath, "utf8");
  return {
    dataset: AdministrativeAreaDatasetSchema.parse(JSON.parse(file)),
    fileHash: createHash("sha256").update(file).digest("hex"),
  };
}

async function seedAdministrativeAreas(
  transaction: Prisma.TransactionClient,
  dataset: AdministrativeAreaDataset,
): Promise<{
  wilayas: number;
  communes: number;
  diff: ReturnType<typeof diffAdministrativeAreas>;
}> {
  const [currentWilayas, currentCommunes] = await Promise.all([
    transaction.wilaya.findMany({
      select: { code: true, nameAr: true, nameFr: true },
    }),
    transaction.commune.findMany({
      select: {
        code: true,
        nameAr: true,
        nameFr: true,
        wilaya: { select: { code: true } },
      },
    }),
  ]);
  const diff = diffAdministrativeAreas(
    currentWilayas,
    currentCommunes.map(({ wilaya, ...commune }) => ({
      ...commune,
      wilayaCode: wilaya.code,
    })),
    dataset,
  );
  if (diff.changedWilayaCodes.length || diff.changedCommuneCodes.length) {
    console.info("Administrative-area import requires human review.", diff);
    throw new Error(
      "Administrative-area changes require human review; no records were imported.",
    );
  }

  const wilayaIds = new Map<string, string>();

  for (const wilaya of dataset.wilayas) {
    const record = await transaction.wilaya.upsert({
      where: { code: wilaya.code },
      create: {
        code: wilaya.code,
        nameAr: wilaya.nameAr,
        nameFr: wilaya.nameFr,
      },
      update: {
        nameAr: wilaya.nameAr,
        nameFr: wilaya.nameFr,
      },
      select: { id: true, code: true },
    });
    wilayaIds.set(record.code, record.id);
  }

  for (const commune of dataset.communes) {
    const wilayaId = wilayaIds.get(commune.wilayaCode);
    if (!wilayaId) {
      throw new Error("Validated commune parent was not imported");
    }
    await transaction.commune.upsert({
      where: { code: commune.code },
      create: {
        code: commune.code,
        wilayaId,
        nameAr: commune.nameAr,
        nameFr: commune.nameFr,
      },
      update: {
        wilayaId,
        nameAr: commune.nameAr,
        nameFr: commune.nameFr,
      },
    });
  }

  return {
    wilayas: dataset.wilayas.length,
    communes: dataset.communes.length,
    diff,
  };
}

async function seedRoles(transaction: Prisma.TransactionClient): Promise<void> {
  const allPermissionKeys = new Set<string>();
  for (const roleKey of ROLE_KEYS) {
    for (const permissionKey of ROLE_PERMISSIONS[roleKey]) {
      allPermissionKeys.add(permissionKey);
    }
  }

  const permissions = new Map<string, string>();
  for (const key of allPermissionKeys) {
    const permission = await transaction.permission.upsert({
      where: { key },
      create: { key },
      update: {},
      select: { id: true, key: true },
    });
    permissions.set(permission.key, permission.id);
  }

  for (const key of ROLE_KEYS) {
    const role = await transaction.role.upsert({
      where: { key },
      create: {
        key,
        name: key,
        isSystem: true,
      },
      update: { isSystem: true },
      select: { id: true },
    });
    await transaction.rolePermission.deleteMany({
      where: { roleId: role.id },
    });
    await transaction.rolePermission.createMany({
      data: ROLE_PERMISSIONS[key].map((permissionKey) => {
        const permissionId = permissions.get(permissionKey);
        if (!permissionId) {
          throw new Error("Seed permission is missing");
        }
        return { roleId: role.id, permissionId };
      }),
    });
  }
}

async function seedBranches(transaction: Prisma.TransactionClient) {
  const seededBranches = [];
  for (const branch of branches) {
    seededBranches.push(
      await transaction.branch.upsert({
        where: { code: branch.code },
        create: branch,
        update: {},
        select: { id: true, code: true },
      }),
    );
  }
  return seededBranches;
}

async function seedCatalog(
  transaction: Prisma.TransactionClient,
  branchRecords: Array<{ id: string; code: string }>,
): Promise<{ products: number; variants: number; stockLevelsCreated: number }> {
  let variantsCreated = 0;
  let stockLevelsCreated = 0;
  let productsCreated = 0;

  for (const productData of catalog) {
    const category = await transaction.category.upsert({
      where: { slug: productData.categorySlug },
      create: {
        slug: productData.categorySlug,
        nameAr: productData.categoryAr,
        nameFr: productData.categoryFr,
      },
      update: {},
      select: { id: true },
    });

    const existingProduct = await transaction.product.findUnique({
      where: { slug: productData.productSlug },
      select: { id: true },
    });
    const product =
      existingProduct ??
      (await transaction.product.create({
        data: {
          slug: productData.productSlug,
          nameAr: productData.productNameAr,
          nameFr: productData.productNameFr,
          descriptionAr: productData.descriptionAr,
          descriptionFr: productData.descriptionFr,
          categoryId: category.id,
        },
        select: { id: true },
      }));
    if (!existingProduct) {
      productsCreated += 1;
    }

    for (const size of productData.sizes) {
      for (const color of productData.colors) {
        const sku = `${productData.skuPrefix}-${color.code}-${size}`;
        const existingVariant = await transaction.variant.findUnique({
          where: { sku },
          select: { id: true },
        });
        const variant =
          existingVariant ??
          (await transaction.variant.create({
            data: {
              productId: product.id,
              sku,
              size,
              color: color.name,
              attributes: { colorCode: color.code },
              priceDzd: productData.priceDzd,
              costDzd: productData.costDzd,
            },
            select: { id: true },
          }));
        if (!existingVariant) {
          variantsCreated += 1;
        }

        for (const [branchIndex, branch] of branchRecords.entries()) {
          const currentLevel = await transaction.stockLevel.findUnique({
            where: {
              variantId_branchId: {
                variantId: variant.id,
                branchId: branch.id,
              },
            },
            select: { id: true },
          });
          if (currentLevel) {
            continue;
          }

          const quantity = 3 + branchIndex;
          await transaction.stockLevel.create({
            data: {
              variantId: variant.id,
              branchId: branch.id,
              quantity,
            },
          });
          await transaction.stockMovement.create({
            data: {
              variantId: variant.id,
              branchId: branch.id,
              type: "RECEIPT",
              quantity,
              reason: "Initial sample inventory seed",
              referenceType: "SEED",
              referenceId: sku,
            },
          });
          stockLevelsCreated += 1;
        }
      }
    }
  }

  return {
    products: productsCreated,
    variants: variantsCreated,
    stockLevelsCreated,
  };
}

async function seedOwner(transaction: Prisma.TransactionClient): Promise<void> {
  if (!ownerSeed.SEED_OWNER_EMAIL || !ownerSeed.SEED_OWNER_PASSWORD) {
    return;
  }

  const email = ownerSeed.SEED_OWNER_EMAIL.trim().toLowerCase();
  const existingUser = await transaction.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existingUser) {
    return;
  }

  const ownerRole = await transaction.role.findUnique({
    where: { key: "OWNER" },
    select: { id: true },
  });
  if (!ownerRole) {
    throw new Error("OWNER role was not seeded");
  }

  await transaction.user.create({
    data: {
      email,
      passwordHash: await hashPassword(ownerSeed.SEED_OWNER_PASSWORD),
      fullName: "Store Owner",
      roleId: ownerRole.id,
      passwordChangedAt: new Date(),
    },
  });
}

async function main() {
  const { dataset, fileHash } = await loadAdministrativeAreaDataset();
  const summary = await prisma.$transaction(async (transaction) => {
    await seedRoles(transaction);
    const seededBranches = await seedBranches(transaction);
    const areas = await seedAdministrativeAreas(transaction, dataset);
    const catalogResult =
      env.NODE_ENV === "production"
        ? { products: 0, variants: 0, stockLevelsCreated: 0 }
        : await seedCatalog(transaction, seededBranches);
    await seedOwner(transaction);
    await transaction.auditLog.create({
      data: {
        action: "seed.baseline.applied",
        entityType: "Seed",
        metadata: {
          sourceRevision: dataset.revision ?? "not-loaded",
          sourceChecksumSha256: dataset.checksumSha256 ?? "not-loaded",
          datasetFileSha256: fileHash,
          wilayas: areas.wilayas,
          communes: areas.communes,
          newWilayaCount: areas.diff.newWilayaCodes.length,
          missingWilayaCount: areas.diff.missingWilayaCodes.length,
          newCommuneCount: areas.diff.newCommuneCodes.length,
          missingCommuneCount: areas.diff.missingCommuneCodes.length,
          branches: seededBranches.length,
          productsCreated: catalogResult.products,
          variantsCreated: catalogResult.variants,
          stockLevelsCreated: catalogResult.stockLevelsCreated,
        },
      },
    });
    return { areas, branches: seededBranches.length, ...catalogResult };
  });

  console.info("Baseline seed completed.", summary);
  console.info("Administrative-area import diff.", summary.areas.diff);
}

main()
  .catch((error: unknown) => {
    console.error("Baseline seed failed.");
    throw error;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
