import "server-only";

import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import { writeAuditLog } from "@/modules/audit/service";
import type {
  PermissionActor,
  PermissionResource,
} from "./permissions";
import { can } from "./permissions";
import { PERMISSION_KEYS, type PermissionKey } from "./role-policy";

const knownPermissions = new Set<string>(PERMISSION_KEYS);

function parsePermissionKey(key: string): PermissionKey {
  if (!knownPermissions.has(key)) {
    throw new Error("Unknown permission key is stored in the database");
  }
  return key as PermissionKey;
}

export class AuthenticationRequiredError extends Error {
  constructor() {
    super("Authentication required");
    this.name = "AuthenticationRequiredError";
  }
}

export class PermissionDeniedError extends Error {
  constructor() {
    super("Permission denied");
    this.name = "PermissionDeniedError";
  }
}

export async function loadCurrentActor(): Promise<PermissionActor | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return null;
  }

  const user = await prisma.user.findFirst({
    where: { id: userId, isActive: true, deletedAt: null },
    select: {
      id: true,
      role: {
        select: {
          key: true,
          permissions: {
            select: { permission: { select: { key: true } } },
          },
        },
      },
      primaryBranchId: true,
      permissionOverrides: {
        select: {
          branchId: true,
          effect: true,
          permission: { select: { key: true } },
        },
      },
    },
  });

  if (!user) {
    return null;
  }

  return {
    id: user.id,
    roleKey: user.role.key,
    primaryBranchId: user.primaryBranchId,
    permissions: user.role.permissions.map(({ permission }) =>
      parsePermissionKey(permission.key),
    ),
    overrides: user.permissionOverrides.map(
      ({ permission, branchId, effect }) => ({
        permissionKey: parsePermissionKey(permission.key),
        branchId,
        effect: effect === "ALLOW" ? "ALLOW" : "DENY",
      }),
    ),
  };
}

export async function requirePermission(
  action: string,
  resource: PermissionResource,
): Promise<PermissionActor> {
  const actor = await loadCurrentActor();
  if (!actor) {
    throw new AuthenticationRequiredError();
  }
  if (!can(actor, action, resource)) {
    throw new PermissionDeniedError();
  }
  return actor;
}

const permissionOverrideSchema = z
  .object({
    userId: z.uuid(),
    permissionKey: z.enum(PERMISSION_KEYS),
    branchId: z.uuid().nullable(),
    effect: z.enum(["ALLOW", "DENY"]),
  })
  .strict();

export async function setPermissionOverride(
  input: unknown,
): Promise<void> {
  const parsed = permissionOverrideSchema.parse(input);
  const actor = await requirePermission("delegate", {
    type: "permissions",
    branchId: parsed.branchId,
  });

  if (
    actor.roleKey !== "OWNER" &&
    (parsed.branchId === null ||
      parsed.branchId !== actor.primaryBranchId ||
      !actor.permissions.includes(parsed.permissionKey))
  ) {
    throw new PermissionDeniedError();
  }

  await prisma.$transaction(async (transaction) => {
    const target = await transaction.user.findFirst({
      where: { id: parsed.userId, isActive: true, deletedAt: null },
      select: { id: true, primaryBranchId: true },
    });
    if (!target || target.primaryBranchId !== parsed.branchId) {
      throw new PermissionDeniedError();
    }

    const permission = await transaction.permission.findUnique({
      where: { key: parsed.permissionKey },
      select: { id: true },
    });
    if (!permission) {
      throw new Error("Permission is not seeded");
    }

    const existing = await transaction.userPermissionOverride.findFirst({
      where: {
        userId: target.id,
        permissionId: permission.id,
        branchId: parsed.branchId,
      },
      select: { id: true },
    });
    const override = existing
      ? await transaction.userPermissionOverride.update({
          where: { id: existing.id },
          data: { effect: parsed.effect },
          select: { id: true },
        })
      : await transaction.userPermissionOverride.create({
          data: {
            userId: target.id,
            permissionId: permission.id,
            branchId: parsed.branchId,
            effect: parsed.effect,
          },
          select: { id: true },
        });

    await transaction.authSession.deleteMany({
      where: { userId: target.id },
    });
    await writeAuditLog(
      {
        actorUserId: actor.id,
        action: `identity.permission_override.${parsed.effect.toLowerCase()}`,
        entityType: "UserPermissionOverride",
        entityId: override.id,
        branchId: parsed.branchId,
        metadata: { permissionKey: parsed.permissionKey },
      },
      transaction,
    );
  });
}
