import { describe, expect, it } from "vitest";
import type { PermissionActor } from "@/modules/identity/permissions";
import { can } from "@/modules/identity/permissions";
import {
  PERMISSION_KEYS,
  ROLE_KEYS,
  ROLE_PERMISSIONS,
  type PermissionKey,
} from "@/modules/identity/role-policy";

function actor(
  roleKey: string,
  permissions: readonly PermissionKey[] = [],
  overrides: PermissionActor["overrides"] = [],
  primaryBranchId: string | null = "branch-a",
): PermissionActor {
  return {
    id: `${roleKey.toLowerCase()}-user`,
    roleKey,
    primaryBranchId,
    permissions,
    overrides,
  };
}

describe("can", () => {
  it("applies the sensitive-action matrix for every seeded role", () => {
    for (const roleKey of ROLE_KEYS) {
      const permissions = ROLE_PERMISSIONS[roleKey];
      const user = actor(roleKey, permissions);
      for (const permission of PERMISSION_KEYS) {
        const separator = permission.lastIndexOf(".");
        const type = permission.slice(0, separator);
        const action = permission.slice(separator + 1);
        expect(
          can(user, action, {
            type,
            branchId: "branch-a",
          }),
          `${roleKey} -> ${permission}`,
        ).toBe(permissions.includes(permission));
      }
    }
  });

  it("denies scoped access without a branch and across branches by default", () => {
    const manager = actor("MANAGER", ROLE_PERMISSIONS.MANAGER);
    expect(can(manager, "read", { type: "orders" })).toBe(false);
    expect(
      can(manager, "read", { type: "orders", branchId: "branch-b" }),
    ).toBe(false);

    const admin = actor("ADMIN", ROLE_PERMISSIONS.ADMIN);
    expect(
      can(admin, "read", { type: "orders", branchId: "branch-b" }),
    ).toBe(false);
  });

  it("honors deny overrides and limits allow overrides to their assigned branch", () => {
    const overrideUser = actor("SALES", ROLE_PERMISSIONS.SALES, [
      {
        permissionKey: "orders.cancel",
        branchId: "branch-a",
        effect: "ALLOW",
      },
      {
        permissionKey: "orders.confirm",
        branchId: "branch-a",
        effect: "DENY",
      },
    ]);

    expect(
      can(overrideUser, "cancel", {
        type: "orders",
        branchId: "branch-a",
      }),
    ).toBe(true);
    expect(
      can(overrideUser, "confirm", {
        type: "orders",
        branchId: "branch-a",
      }),
    ).toBe(false);
    expect(
      can(overrideUser, "cancel", {
        type: "orders",
        branchId: "branch-b",
      }),
    ).toBe(false);
  });

  it("does not treat a branchless account as global and rejects unknown actions", () => {
    const unassignedManager = actor(
      "MANAGER",
      ROLE_PERMISSIONS.MANAGER,
      [],
      null,
    );
    expect(
      can(unassignedManager, "read", {
        type: "orders",
        branchId: "branch-a",
      }),
    ).toBe(false);
    expect(
      can(actor("OWNER", ROLE_PERMISSIONS.OWNER), "root", {
        type: "orders",
      }),
    ).toBe(false);
  });
});
