import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { writeAuditLog } from "@/modules/audit/service";
import {
  PermissionDeniedError,
  loadCurrentActor,
} from "@/modules/identity/service";
import { can } from "@/modules/identity/permissions";

const shippingRateSchema = z
  .object({
    id: z.uuid().optional(),
    wilayaId: z.uuid(),
    communeId: z.uuid().nullable().optional(),
    deliveryType: z.enum(["HOME", "STOP_DESK"]),
    priceDzd: z.number().int().min(0).max(100_000_000),
    estimatedDaysMin: z.number().int().min(0).max(365).nullable().optional(),
    estimatedDaysMax: z.number().int().min(0).max(365).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    ({ estimatedDaysMin, estimatedDaysMax }) =>
      estimatedDaysMin == null ||
      estimatedDaysMax == null ||
      estimatedDaysMin <= estimatedDaysMax,
  );

export async function listShippingConfiguration() {
  const actor = await loadCurrentActor();
  if (
    !actor ||
    !can(actor, "manage", {
      type: "shipping",
      branchId: actor.roleKey === "OWNER" ? null : actor.primaryBranchId,
    })
  ) {
    throw new PermissionDeniedError();
  }
  const [wilayas, communes, rates] = await Promise.all([
    prisma.wilaya.findMany({
      where: { isActive: true },
      orderBy: { nameFr: "asc" },
      select: { id: true, code: true, nameAr: true, nameFr: true },
    }),
    prisma.commune.findMany({
      where: { isActive: true, wilaya: { isActive: true } },
      orderBy: { nameFr: "asc" },
      select: { id: true, code: true, nameAr: true, nameFr: true, wilayaId: true },
    }),
    prisma.shippingRate.findMany({
      where: { deletedAt: null },
      orderBy: [{ wilayaId: "asc" }, { communeId: "asc" }, { deliveryType: "asc" }],
      select: {
        id: true,
        wilayaId: true,
        communeId: true,
        deliveryType: true,
        priceDzd: true,
        estimatedDaysMin: true,
        estimatedDaysMax: true,
        isActive: true,
      },
    }),
  ]);
  return { actor, wilayas, communes, rates };
}

export async function saveShippingRate(rawInput: unknown) {
  const input = shippingRateSchema.parse(rawInput);
  const actor = await loadCurrentActor();
  if (
    !actor ||
    !can(actor, "manage", {
      type: "shipping",
      branchId: actor.roleKey === "OWNER" ? null : actor.primaryBranchId,
    })
  ) {
    throw new PermissionDeniedError();
  }

  return prisma.$transaction(async (transaction) => {
    const wilaya = await transaction.wilaya.findFirst({
      where: { id: input.wilayaId, isActive: true },
      select: { id: true },
    });
    if (!wilaya) throw new Error("Wilaya not found");
    if (
      input.communeId &&
      !(await transaction.commune.findFirst({
        where: {
          id: input.communeId,
          wilayaId: input.wilayaId,
          isActive: true,
        },
        select: { id: true },
      }))
    ) {
      throw new Error("Commune not found");
    }

    const data = {
      wilayaId: input.wilayaId,
      communeId: input.communeId ?? null,
      deliveryType: input.deliveryType,
      priceDzd: input.priceDzd,
      estimatedDaysMin: input.estimatedDaysMin ?? null,
      estimatedDaysMax: input.estimatedDaysMax ?? null,
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    };
    const rate = input.id
      ? await transaction.shippingRate.update({
          where: { id: input.id },
          data,
          select: { id: true },
        })
      : await transaction.shippingRate.create({
          data,
          select: { id: true },
        });
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: input.id
          ? "shipping.rate.updated"
          : "shipping.rate.created",
        entityType: "ShippingRate",
        entityId: rate.id,
        metadata: {
          wilayaId: input.wilayaId,
          communeId: input.communeId ?? null,
          deliveryType: input.deliveryType,
          priceDzd: input.priceDzd,
        },
      },
      transaction,
    );
    return rate;
  });
}
