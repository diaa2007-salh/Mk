import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { requireAdminActor } from "./_lib";
import "@/components/admin/admin.css";

export const metadata = { title: "Administration | MK Fashion" };

export default async function AdminLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const actor = await requireAdminActor();
  return <AdminShell roleKey={actor.roleKey} hasBranch={Boolean(actor.primaryBranchId)}>{children}</AdminShell>;
}
