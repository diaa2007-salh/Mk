import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { writeAuditLog } from "@/modules/audit/service";
import { can } from "@/modules/identity/permissions";
import {
  PermissionDeniedError,
  loadCurrentActor,
  requirePermission,
} from "@/modules/identity/service";
import { PUBLIC_ACTOR } from "@/modules/orders/core";
import {
  deleteCloudinaryImage,
  uploadCloudinaryImage,
} from "@/lib/storage/cloudinary";

const publicCatalogQuerySchema = z
  .object({
    category: z.string().trim().min(1).max(100).optional(),
    search: z.string().trim().max(100).optional(),
    minPrice: z.coerce.number().int().min(0).optional(),
    maxPrice: z.coerce.number().int().min(0).optional(),
    size: z.string().trim().max(32).optional(),
    color: z.string().trim().max(64).optional(),
    sort: z.enum(["newest", "price_asc", "price_desc"]).default("newest"),
    take: z.coerce.number().int().min(1).max(48).default(24),
  })
  .strict()
  .refine(
    (value) =>
      value.minPrice === undefined ||
      value.maxPrice === undefined ||
      value.minPrice <= value.maxPrice,
    { message: "Invalid price range" },
  );

const productCreateSchema = z
  .object({
    slug: z.string().trim().min(2).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    nameAr: z.string().trim().min(1).max(200),
    nameFr: z.string().trim().min(1).max(200),
    descriptionAr: z.string().trim().max(10_000).optional(),
    descriptionFr: z.string().trim().max(10_000).optional(),
    categoryId: z.uuid().optional(),
    sizeChart: z.array(
      z.object({
        size: z.string().trim().min(1).max(32),
        chestCm: z.number().positive().max(300).optional(),
        waistCm: z.number().positive().max(300).optional(),
        hipCm: z.number().positive().max(300).optional(),
        lengthCm: z.number().positive().max(300).optional(),
      }).strict(),
    ).max(30).default([]),
    variants: z
      .array(
        z
          .object({
            sku: z.string().trim().min(1).max(80),
            size: z.string().trim().max(32).optional(),
            color: z.string().trim().max(64).optional(),
            colorCode: z.string().trim().max(32).optional(),
            priceDzd: z.number().int().min(0).max(100_000_000),
            costDzd: z.number().int().min(0).max(100_000_000),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();

const productUpdateSchema = z
  .object({
    id: z.uuid(),
    slug: z
      .string()
      .trim()
      .min(2)
      .max(160)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .optional(),
    nameAr: z.string().trim().min(1).max(200).optional(),
    nameFr: z.string().trim().min(1).max(200).optional(),
    descriptionAr: z.string().trim().max(10_000).nullable().optional(),
    descriptionFr: z.string().trim().max(10_000).nullable().optional(),
    categoryId: z.uuid().nullable().optional(),
    sizeChart: z.array(
      z.object({
        size: z.string().trim().min(1).max(32),
        chestCm: z.number().positive().max(300).optional(),
        waistCm: z.number().positive().max(300).optional(),
        hipCm: z.number().positive().max(300).optional(),
        lengthCm: z.number().positive().max(300).optional(),
      }).strict(),
    ).max(30).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 1);

const categorySchema = z
  .object({
    slug: z.string().trim().min(2).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    nameAr: z.string().trim().min(1).max(120),
    nameFr: z.string().trim().min(1).max(120),
    parentId: z.uuid().nullable().optional(),
    sortOrder: z.number().int().min(0).max(100_000).default(0),
  })
  .strict();

const variantUpdateSchema = z
  .object({
    id: z.uuid(),
    sku: z.string().trim().min(1).max(80).optional(),
    size: z.string().trim().max(32).nullable().optional(),
    color: z.string().trim().max(64).nullable().optional(),
    colorCode: z.string().trim().max(32).nullable().optional(),
    priceDzd: z.number().int().min(0).max(100_000_000).optional(),
    costDzd: z.number().int().min(0).max(100_000_000).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 1);

const variantCreateSchema = z
  .object({
    productId: z.uuid(),
    sku: z.string().trim().min(1).max(80),
    size: z.string().trim().max(32).optional(),
    color: z.string().trim().max(64).optional(),
    colorCode: z.string().trim().max(32).optional(),
    priceDzd: z.number().int().min(0).max(100_000_000),
    costDzd: z.number().int().min(0).max(100_000_000),
  })
  .strict();

const productImageSchema = z
  .object({
    productId: z.uuid(),
    colorCode: z.string().trim().max(32).optional(),
    altAr: z.string().trim().max(300).optional(),
    altFr: z.string().trim().max(300).optional(),
  })
  .strict();

const productImageDeleteSchema = z.object({ imageId: z.uuid() }).strict();

const categoryUpdateSchema = z
  .object({
    id: z.uuid(),
    slug: z.string().trim().min(2).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
    nameAr: z.string().trim().min(1).max(120).optional(),
    nameFr: z.string().trim().min(1).max(120).optional(),
    parentId: z.uuid().nullable().optional(),
    sortOrder: z.number().int().min(0).max(100_000).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 1);

function colorCodeFromAttributes(attributes: unknown): string | null {
  if (
    typeof attributes === "object" &&
    attributes !== null &&
    !Array.isArray(attributes) &&
    "colorCode" in attributes &&
    typeof attributes.colorCode === "string"
  ) {
    return attributes.colorCode;
  }
  return null;
}

export async function listPublicCollections(rawInput: unknown) {
  if (!can(PUBLIC_ACTOR, "public_read", { type: "catalog" })) {
    throw new Error("Public catalog access is not configured");
  }
  const filters = publicCatalogQuerySchema.parse(rawInput);
  const products = await prisma.product.findMany({
    where: {
      isActive: true,
      deletedAt: null,
      ...(filters.category
        ? { category: { slug: filters.category, isActive: true } }
        : {}),
      ...(filters.search
        ? {
            OR: [
              { nameAr: { contains: filters.search, mode: "insensitive" } },
              { nameFr: { contains: filters.search, mode: "insensitive" } },
              { variants: { some: { sku: { contains: filters.search, mode: "insensitive" } } } },
            ],
          }
        : {}),
      variants: {
        some: {
          isActive: true,
          deletedAt: null,
          ...(filters.size ? { size: filters.size } : {}),
          ...(filters.color ? { color: filters.color } : {}),
          ...(filters.minPrice !== undefined || filters.maxPrice !== undefined
            ? {
                priceDzd: {
                  ...(filters.minPrice !== undefined
                    ? { gte: filters.minPrice }
                    : {}),
                  ...(filters.maxPrice !== undefined
                    ? { lte: filters.maxPrice }
                    : {}),
                },
              }
            : {}),
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: filters.take,
    select: {
      slug: true,
      nameAr: true,
      nameFr: true,
      descriptionAr: true,
      descriptionFr: true,
      sizeChart: true,
      category: { select: { slug: true, nameAr: true, nameFr: true } },
      images: {
        orderBy: { sortOrder: "asc" },
        select: { url: true, altAr: true, altFr: true, colorCode: true },
      },
      variants: {
        where: {
          isActive: true,
          deletedAt: null,
          ...(filters.size ? { size: filters.size } : {}),
          ...(filters.color ? { color: filters.color } : {}),
        },
        select: {
          id: true,
          size: true,
          color: true,
          attributes: true,
          priceDzd: true,
          stockLevels: {
            where: { branch: { isActive: true, deletedAt: null } },
            select: {
              quantity: true,
              branch: { select: { code: true, name: true } },
            },
          },
        },
      },
    },
  });

  const result = products.map((product) => ({
    ...product,
    variants: product.variants.map(({ attributes, ...variant }) => ({
      ...variant,
      colorCode: colorCodeFromAttributes(attributes),
      stockByBranch: variant.stockLevels.map((stock) => ({
        branchCode: stock.branch.code,
        branchName: stock.branch.name,
        quantity: stock.quantity,
      })),
      stockLevels: undefined,
    })),
  }));
  if (filters.sort === "price_asc" || filters.sort === "price_desc") {
    const direction = filters.sort === "price_asc" ? 1 : -1;
    result.sort((left, right) => {
      const leftPrice = Math.min(...left.variants.map(({ priceDzd }) => priceDzd));
      const rightPrice = Math.min(...right.variants.map(({ priceDzd }) => priceDzd));
      return direction * (leftPrice - rightPrice);
    });
  }
  return result;
}

export async function getPublicProduct(slug: string) {
  if (!can(PUBLIC_ACTOR, "public_read", { type: "catalog" })) {
    throw new Error("Public catalog access is not configured");
  }
  const safeSlug = z.string().trim().min(2).max(160).parse(slug);
  const product = await prisma.product.findFirst({
    where: { slug: safeSlug, isActive: true, deletedAt: null },
    select: {
      slug: true,
      nameAr: true,
      nameFr: true,
      descriptionAr: true,
      descriptionFr: true,
      sizeChart: true,
      category: { select: { slug: true, nameAr: true, nameFr: true } },
      images: {
        orderBy: { sortOrder: "asc" },
        select: { url: true, altAr: true, altFr: true, sortOrder: true, colorCode: true },
      },
      variants: {
        where: { isActive: true, deletedAt: null },
        select: {
          id: true,
          sku: true,
          size: true,
          color: true,
          attributes: true,
          priceDzd: true,
          stockLevels: {
            where: { branch: { isActive: true, deletedAt: null } },
            select: {
              quantity: true,
              branch: { select: { id: true, name: true, code: true } },
            },
          },
        },
      },
    },
  });
  if (!product) {
    return null;
  }
  return {
    ...product,
    variants: product.variants.map(({ attributes, ...variant }) => ({
      ...variant,
      colorCode: colorCodeFromAttributes(attributes),
      stockByBranch: variant.stockLevels.map((level) => ({
        branchId: level.branch.id,
        branchCode: level.branch.code,
        branchName: level.branch.name,
        quantity: level.quantity,
      })),
      stockLevels: undefined,
    })),
  };
}

export async function listPublicBranches() {
  if (!can(PUBLIC_ACTOR, "public_read", { type: "catalog" })) {
    throw new Error("Public branch access is not configured");
  }
  const branches = await prisma.branch.findMany({
    where: { isActive: true, deletedAt: null },
    orderBy: { name: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      address: true,
    },
  });
  return branches;
}

export async function listPublicWilayas() {
  if (!can(PUBLIC_ACTOR, "public_read", { type: "catalog" })) {
    throw new Error("Public location access is not configured");
  }
  return prisma.wilaya.findMany({
    where: { isActive: true },
    orderBy: { nameAr: "asc" },
    select: { id: true, code: true, nameAr: true, nameFr: true },
  });
}

export async function listPublicCommunes(wilayaIdInput: unknown) {
  if (!can(PUBLIC_ACTOR, "public_read", { type: "catalog" })) {
    throw new Error("Public location access is not configured");
  }
  const wilayaId = z.uuid().parse(wilayaIdInput);
  return prisma.commune.findMany({
    where: { wilayaId, isActive: true, wilaya: { isActive: true } },
    orderBy: { nameAr: "asc" },
    select: { id: true, code: true, nameAr: true, nameFr: true },
  });
}

export async function listPublicCategories() {
  if (!can(PUBLIC_ACTOR, "public_read", { type: "catalog" })) {
    throw new Error("Public catalog access is not configured");
  }
  return prisma.category.findMany({
    where: { isActive: true, deletedAt: null },
    orderBy: { sortOrder: "asc" },
    select: { slug: true, nameAr: true, nameFr: true },
  });
}

export async function createProduct(rawInput: unknown) {
  const input = productCreateSchema.parse(rawInput);
  const actor = await requirePermission("manage", {
    type: "catalog",
    branchId: null,
  });
  if (
    !can(actor, "manage", {
      type: "finance",
      branchId: actor.primaryBranchId,
    })
  ) {
    throw new PermissionDeniedError();
  }
  const product = await prisma.$transaction(async (transaction) => {
    const created = await transaction.product.create({
      data: {
        slug: input.slug,
        nameAr: input.nameAr,
        nameFr: input.nameFr,
        descriptionAr: input.descriptionAr,
        descriptionFr: input.descriptionFr,
        categoryId: input.categoryId,
        sizeChart: input.sizeChart,
        variants: {
          create: input.variants.map((variant) => ({
            sku: variant.sku,
            size: variant.size,
            color: variant.color,
            attributes: variant.colorCode
              ? { colorCode: variant.colorCode }
              : {},
            priceDzd: variant.priceDzd,
            costDzd: variant.costDzd,
          })),
        },
      },
      select: { id: true, slug: true },
    });
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: "catalog.product.created",
        entityType: "Product",
        entityId: created.id,
        metadata: { variantCount: input.variants.length },
      },
      transaction,
    );
    return created;
  });
  return product;
}

export async function updateProduct(rawInput: unknown) {
  const input = productUpdateSchema.parse(rawInput);
  const actor = await requirePermission("manage", {
    type: "catalog",
    branchId: null,
  });
  const { id, ...data } = input;
  return prisma.$transaction(async (transaction) => {
    const existing = await transaction.product.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!existing) {
      throw new Error("Product not found");
    }
    const updated = await transaction.product.update({
      where: { id },
      data,
      select: { id: true, slug: true },
    });
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: "catalog.product.updated",
        entityType: "Product",
        entityId: id,
      },
      transaction,
    );
    return updated;
  });
}

export async function archiveProduct(rawId: unknown) {
  const id = z.uuid().parse(rawId);
  const actor = await requirePermission("manage", {
    type: "catalog",
    branchId: null,
  });
  return prisma.$transaction(async (transaction) => {
    const updated = await transaction.product.updateMany({
      where: { id, deletedAt: null },
      data: { isActive: false, deletedAt: new Date() },
    });
    if (updated.count !== 1) {
      throw new Error("Product not found");
    }
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: "catalog.product.archived",
        entityType: "Product",
        entityId: id,
      },
      transaction,
    );
  });
}

export async function createCategory(rawInput: unknown) {
  const input = categorySchema.parse(rawInput);
  const actor = await requirePermission("manage", {
    type: "catalog",
    branchId: null,
  });
  return prisma.$transaction(async (transaction) => {
    const category = await transaction.category.create({
      data: input,
      select: { id: true, slug: true },
    });
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: "catalog.category.created",
        entityType: "Category",
        entityId: category.id,
      },
      transaction,
    );
    return category;
  });
}

export async function updateCategory(rawInput: unknown) {
  const input = categoryUpdateSchema.parse(rawInput);
  const actor = await requirePermission("manage", {
    type: "catalog",
    branchId: null,
  });
  const { id, ...data } = input;
  return prisma.$transaction(async (transaction) => {
    const category = await transaction.category.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!category) {
      throw new Error("Category not found");
    }
    const updated = await transaction.category.update({
      where: { id },
      data,
      select: { id: true, slug: true },
    });
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: "catalog.category.updated",
        entityType: "Category",
        entityId: id,
      },
      transaction,
    );
    return updated;
  });
}

export async function archiveCategory(rawId: unknown) {
  const id = z.uuid().parse(rawId);
  const actor = await requirePermission("manage", {
    type: "catalog",
    branchId: null,
  });
  return prisma.$transaction(async (transaction) => {
    const updated = await transaction.category.updateMany({
      where: { id, deletedAt: null },
      data: { isActive: false, deletedAt: new Date() },
    });
    if (updated.count !== 1) {
      throw new Error("Category not found");
    }
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: "catalog.category.archived",
        entityType: "Category",
        entityId: id,
      },
      transaction,
    );
  });
}

export async function updateVariant(rawInput: unknown) {
  const input = variantUpdateSchema.parse(rawInput);
  const actor = await requirePermission("manage", {
    type: "catalog",
    branchId: null,
  });
  if (
    input.costDzd !== undefined &&
    !can(actor, "manage", {
      type: "finance",
      branchId: actor.primaryBranchId,
    })
  ) {
    throw new PermissionDeniedError();
  }
  const { id, colorCode, ...data } = input;
  const current = await prisma.variant.findFirst({
    where: { id, deletedAt: null },
    select: { attributes: true },
  });
  if (!current) {
    throw new Error("Variant not found");
  }
  const attributes =
    colorCode === undefined
      ? undefined
      : { ...current.attributes as Record<string, unknown>, colorCode };
  return prisma.$transaction(async (transaction) => {
    const variant = await transaction.variant.update({
      where: { id },
      data: {
        ...data,
        ...(attributes === undefined ? {} : { attributes }),
      },
      select: { id: true, sku: true, size: true, color: true },
    });
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: "catalog.variant.updated",
        entityType: "Variant",
        entityId: id,
      },
      transaction,
    );
    return variant;
  });
}

export async function createVariant(rawInput: unknown) {
  const input = variantCreateSchema.parse(rawInput);
  const actor = await requirePermission("manage", {
    type: "catalog",
    branchId: null,
  });
  if (
    !can(actor, "manage", {
      type: "finance",
      branchId: actor.primaryBranchId,
    })
  ) {
    throw new PermissionDeniedError();
  }
  return prisma.$transaction(async (transaction) => {
    const product = await transaction.product.findFirst({
      where: { id: input.productId, deletedAt: null },
      select: { id: true },
    });
    if (!product) throw new Error("Product not found");
    const variant = await transaction.variant.create({
      data: {
        productId: input.productId,
        sku: input.sku,
        size: input.size,
        color: input.color,
        attributes: input.colorCode ? { colorCode: input.colorCode } : {},
        priceDzd: input.priceDzd,
        costDzd: input.costDzd,
      },
      select: { id: true, sku: true, size: true, color: true },
    });
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: "catalog.variant.created",
        entityType: "Variant",
        entityId: variant.id,
        metadata: { productId: input.productId },
      },
      transaction,
    );
    return variant;
  });
}

const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;
const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

function hasExpectedImageSignature(bytes: Uint8Array, contentType: string): boolean {
  if (contentType === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (contentType === "image/png") {
    return Buffer.from(bytes.subarray(0, 8)).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
  }
  return (
    contentType === "image/webp" &&
    Buffer.from(bytes.subarray(0, 4)).toString("ascii") === "RIFF" &&
    Buffer.from(bytes.subarray(8, 12)).toString("ascii") === "WEBP"
  );
}

export async function uploadProductImage(
  rawInput: unknown,
  file: File | null,
) {
  const actor = await requirePermission("manage", {
    type: "catalog",
    branchId: null,
  });
  const input = productImageSchema.parse(rawInput);
  if (!(file instanceof File)) {
    throw new z.ZodError([
      { code: "custom", message: "An image file is required", path: ["file"] },
    ]);
  }
  const product = await prisma.product.findFirst({
    where: { id: input.productId, deletedAt: null },
    select: {
      id: true,
      images: { select: { sortOrder: true }, orderBy: { sortOrder: "desc" }, take: 1 },
      variants: { where: { deletedAt: null }, select: { color: true, attributes: true } },
    },
  });
  if (!product) throw new Error("Product not found");
  if (input.colorCode && !product.variants.some((variant) => {
    if (variant.color === input.colorCode) return true;
    const attributes = variant.attributes;
    return typeof attributes === "object" && attributes !== null &&
      !Array.isArray(attributes) && "colorCode" in attributes &&
      attributes.colorCode === input.colorCode;
  })) {
    throw new z.ZodError([]);
  }
  if (
    file.size < 1 ||
    file.size > MAX_PRODUCT_IMAGE_BYTES ||
    !allowedImageTypes.has(file.type)
  ) {
    throw new z.ZodError([]);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!hasExpectedImageSignature(bytes, file.type)) throw new z.ZodError([]);

  const remoteImage = await uploadCloudinaryImage(
    bytes,
    "product-image",
    file.type,
  );
  try {
    return await prisma.$transaction(async (transaction) => {
      const image = await transaction.productImage.create({
        data: {
          productId: input.productId,
          url: remoteImage.url,
          publicId: remoteImage.publicId,
          colorCode: input.colorCode,
          altAr: input.altAr,
          altFr: input.altFr,
          sortOrder: (product.images[0]?.sortOrder ?? -1) + 1,
        },
        select: { id: true, url: true, colorCode: true },
      });
      await writeAuditLog(
        {
          actorUserId: actor.id,
          action: "catalog.product_image.created",
          entityType: "ProductImage",
          entityId: image.id,
          metadata: { productId: input.productId, colorCode: input.colorCode ?? null },
        },
        transaction,
      );
      return image;
    });
  } catch (error) {
    try {
      await deleteCloudinaryImage(remoteImage.publicId);
    } catch {
      throw new Error("Product image cleanup failed after database error");
    }
    throw error;
  }
}

export async function deleteProductImage(rawInput: unknown) {
  const { imageId } = productImageDeleteSchema.parse(rawInput);
  const actor = await requirePermission("manage", {
    type: "catalog",
    branchId: null,
  });
  const image = await prisma.productImage.findFirst({
    where: { id: imageId },
    select: { id: true, productId: true, publicId: true, colorCode: true },
  });
  if (!image) throw new Error("Product image not found");

  await deleteCloudinaryImage(image.publicId);
  await prisma.$transaction(async (transaction) => {
    await transaction.productImage.delete({ where: { id: image.id } });
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: "catalog.product_image.deleted",
        entityType: "ProductImage",
        entityId: image.id,
        metadata: { productId: image.productId, colorCode: image.colorCode },
      },
      transaction,
    );
  });
}

export async function archiveVariant(rawId: unknown) {
  const id = z.uuid().parse(rawId);
  const actor = await requirePermission("manage", {
    type: "catalog",
    branchId: null,
  });
  return prisma.$transaction(async (transaction) => {
    const updated = await transaction.variant.updateMany({
      where: { id, deletedAt: null },
      data: { isActive: false, deletedAt: new Date() },
    });
    if (updated.count !== 1) {
      throw new Error("Variant not found");
    }
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: "catalog.variant.archived",
        entityType: "Variant",
        entityId: id,
      },
      transaction,
    );
  });
}

export async function listCategoriesForAdmin() {
  const actor = await loadCurrentActor();
  if (
    !actor ||
    !can(actor, "read", { type: "catalog", branchId: actor.primaryBranchId })
  ) {
    throw new PermissionDeniedError();
  }
  return prisma.category.findMany({
    where: { deletedAt: null },
    orderBy: { sortOrder: "asc" },
    select: {
      id: true,
      slug: true,
      nameAr: true,
      nameFr: true,
      isActive: true,
      sortOrder: true,
      _count: { select: { products: true } },
    },
  });
}

export async function listProductsForAdmin() {
  const actor = await loadCurrentActor();
  if (
    !actor ||
    !can(actor, "read", { type: "catalog", branchId: actor.primaryBranchId })
  ) {
    throw new PermissionDeniedError();
  }
  const canReadCost = can(actor, "read", {
    type: "finance",
    branchId: actor.primaryBranchId,
  });
  const products = await prisma.product.findMany({
    where: { deletedAt: null },
    orderBy: { updatedAt: "desc" },
    take: 100,
    select: {
      id: true,
      slug: true,
      nameAr: true,
      nameFr: true,
      isActive: true,
      sizeChart: true,
      images: {
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          url: true,
          altAr: true,
          altFr: true,
          colorCode: true,
          sortOrder: true,
        },
      },
      category: { select: { nameAr: true, nameFr: true } },
      variants: {
        where: { deletedAt: null },
        orderBy: [{ color: "asc" }, { size: "asc" }],
        select: {
          id: true,
          sku: true,
          size: true,
          color: true,
          attributes: true,
          priceDzd: true,
          costDzd: true,
          isActive: true,
        },
      },
    },
  });
  const withColorCodes = products.map(({ variants, ...product }) => ({
    ...product,
    variants: variants.map(({ attributes, ...variant }) => ({
      ...variant,
      colorCode: colorCodeFromAttributes(attributes),
    })),
  }));
  return canReadCost
    ? withColorCodes
    : withColorCodes.map(({ variants, ...product }) => ({
        ...product,
        variants: variants.map((variant) => ({
          id: variant.id,
          sku: variant.sku,
          size: variant.size,
          color: variant.color,
          colorCode: variant.colorCode,
          priceDzd: variant.priceDzd,
          costDzd: undefined,
          isActive: variant.isActive,
        })),
      }));
}
