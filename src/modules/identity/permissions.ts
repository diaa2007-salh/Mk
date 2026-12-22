import { PERMISSION_KEYS, type PermissionKey } from "./role-policy";

export type PermissionEffect = "ALLOW" | "DENY";

export interface PermissionOverride {
  permissionKey: PermissionKey;
  branchId: string | null;
  effect: PermissionEffect;
}

export interface PermissionActor {
  id: string;
  roleKey: string;
  primaryBranchId: string | null;
  permissions: readonly PermissionKey[];
  overrides: readonly PermissionOverride[];
}

export interface PermissionResource {
  type: string;
  branchId?: string | null;
}

const BRANCH_SCOPED_RESOURCES = new Set([
  "orders",
  "customers",
  "inventory",
  "shipping",
  "expenses",
  "transfers",
  "purchases",
  "finance",
  "marketing",
  "export",
  "audit",
  "users",
  "permissions",
]);

function isPermissionKey(key: string): key is PermissionKey {
  return PERMISSION_KEYS.some((knownKey) => knownKey === key);
}

export function can(
  user: PermissionActor,
  action: string,
  resource: PermissionResource,
): boolean {
  const permissionKey = `${resource.type}.${action}`;
  if (!isPermissionKey(permissionKey)) {
    return false;
  }
  if (user.roleKey === "OWNER") {
    return true;
  }

  const isBranchScoped = BRANCH_SCOPED_RESOURCES.has(resource.type);
  const canCrossBranches = user.permissions.includes("branches.cross_access");
  const branchId = resource.branchId ?? null;

  if (isBranchScoped) {
    if (!branchId && !canCrossBranches) {
      return false;
    }
    if (
      branchId &&
      user.primaryBranchId !== branchId &&
      !canCrossBranches
    ) {
      return false;
    }
  }

  const matchingOverride = user.overrides.find(
    (override) =>
      override.permissionKey === permissionKey &&
      override.branchId === branchId,
  );
  if (matchingOverride?.effect === "DENY") {
    return false;
  }
  if (matchingOverride?.effect === "ALLOW") {
    return true;
  }

  return user.permissions.some((key) => key === permissionKey);
}
