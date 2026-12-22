import { listCustomers } from "@/modules/admin/service";
import { listBranches } from "@/modules/inventory/service";
import Link from "next/link";
import { AccessDenied } from "@/components/admin/access-denied";
import { DataTable } from "@/components/admin/data-table";
import { Notice, PageHeader, StatusPill } from "@/components/admin/ui";
import { hasAccess, requireAdminActor } from "../_lib";

export const dynamic = "force-dynamic";

export default async function CustomersPage() {
  const actor = await requireAdminActor();
  const crossBranch = actor.roleKey === "OWNER" || actor.permissions.includes("branches.cross_access");
  if (!hasAccess(actor, "customers", "read", crossBranch ? null : actor.primaryBranchId)) return <AccessDenied title="Customers" />;
  const branches = actor.roleKey === "OWNER" ? await listBranches() : [];
  const branchId = actor.roleKey === "OWNER" ? branches[0]?.id : actor.primaryBranchId;
  if (!branchId) return <AccessDenied title="Customers" />;
  const customers = await listCustomers({ branchId, limit: 100 });
  const rows = customers.map((customer) => {
    const risk = customer.riskFlag === "REVIEW" ? "Review advised" : "No advisory";
    return {
      id: customer.id,
      customer: customer.fullName || "Unnamed customer",
      phone: customer.phone,
      orders: customer.orderCount,
      risk,
      status: risk,
    };
  });
  return (
    <>
      <PageHeader eyebrow="Operations / Relationships" title="Customers" description="A branch-scoped customer overview with a human-reviewed advisory signal." />
      <Notice tone="warning"><strong>Advisory only:</strong> risk flags suggest a manual review of order history. They never block, reject or restrict a customer automatically.</Notice>
      <div className="panel"><div className="panel-heading"><div><h2>Customer directory</h2><p>Showing up to 100 recently active customers in your authorized branch scope</p></div></div><DataTable rows={rows} searchPlaceholder="Search name or permitted contact…" columns={[
        { key: "customer", label: "Customer", render: (row) => <Link className="inline-link" href={`/admin/customers/${row.id}`}>{row.customer}</Link> }, { key: "phone", label: "Phone" }, { key: "orders", label: "Recent orders (up to 20)" },
        { key: "risk", label: "Advisory", render: (row) => <StatusPill tone={row.risk === "Review advised" ? "amber" : "green"}>{row.risk}</StatusPill> },
      ]} /></div>
      <p className="muted customer-risk-footnote">Review is suggested only when at least 3 of the 20 most recent visible orders exist and at least 60% are marked no-answer or cancelled. Returned orders are not counted. This is not a credit or fraud decision.</p>
    </>
  );
}
