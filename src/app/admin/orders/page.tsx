import Link from "next/link";
import { listOrders } from "@/modules/orders/service";
import { DataTable } from "@/components/admin/data-table";
import { AccessDenied } from "@/components/admin/access-denied";
import { PageHeader, StatusPill } from "@/components/admin/ui";
import { formatDzd, formatDate, hasAccess, requireAdminActor } from "../_lib";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const actor = await requireAdminActor();
  const crossBranch = actor.roleKey === "OWNER" || actor.permissions.includes("branches.cross_access");
  if (!hasAccess(actor, "orders", "read", crossBranch ? null : actor.primaryBranchId)) return <AccessDenied title="Orders" />;
  const canReadCustomer = hasAccess(actor, "orders", "customer.read", crossBranch ? null : actor.primaryBranchId);
  const orders = await listOrders({ limit: 100 });
  const rows = orders.map((order) => ({
    id: order.id,
    code: order.publicCode,
    customer: canReadCustomer ? order.customerName : "Restricted",
    phone: canReadCustomer ? order.phone : "Restricted",
    total: formatDzd(order.totalDzd),
    status: order.status,
    branch: order.fulfillmentBranchId ? order.fulfillmentBranchId.slice(0, 8) : "Unassigned",
    date: formatDate(order.createdAt),
    href: `/admin/orders/${order.id}`,
  }));
  const tones: Record<string, "green" | "amber" | "red" | "blue" | "neutral"> = {
    DELIVERED: "green", CONFIRMED: "blue", PREPARING: "amber", CANCELLED: "red", RETURNED: "red", NEW: "blue",
  };
  return (
    <>
      <PageHeader eyebrow="Workspace / Orders" title="Orders" description="Review order details, status history and permitted next steps." />
      <section className="panel">
        <DataTable
          rows={rows}
          searchPlaceholder="Search order, customer or phone…"
          columns={[
            { key: "code", label: "Order", render: (row) => <Link className="inline-link" href={row.href}>{row.code}</Link> },
            { key: "customer", label: "Customer" },
            { key: "phone", label: "Phone" },
            { key: "total", label: "Order total" },
            { key: "status", label: "Status", render: (row) => <StatusPill tone={tones[row.status] ?? "neutral"}>{row.status.replaceAll("_", " ")}</StatusPill> },
            { key: "branch", label: "Branch" },
            { key: "date", label: "Created" },
          ]}
        />
      </section>
    </>
  );
}
