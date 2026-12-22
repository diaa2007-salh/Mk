import "server-only";

import { redirect } from "next/navigation";
import { loadCurrentActor } from "@/modules/identity/service";
import type { PermissionActor } from "@/modules/identity/permissions";
import { can } from "@/modules/identity/permissions";

export async function requireAdminActor(): Promise<PermissionActor> {
  const actor = await loadCurrentActor();
  if (!actor) redirect("/api/auth/signin");
  return actor;
}

export function hasAccess(
  actor: PermissionActor,
  resource: string,
  action: string,
  branchId?: string | null,
): boolean {
  return can(actor, action, { type: resource, branchId });
}

export function formatDzd(amount: number): string {
  return new Intl.NumberFormat("fr-DZ", {
    style: "currency",
    currency: "DZD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("fr-DZ", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}
