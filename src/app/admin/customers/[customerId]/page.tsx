import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import {
  CustomerNotFoundError,
  getCustomerDetail,
} from "@/modules/admin/service";
import { calculateCustomerRiskFlag } from "@/modules/admin/customer-risk";
import { AccessDenied } from "@/components/admin/access-denied";
import { DataTable } from "@/components/admin/data-table";
import { Notice, PageHeader, StatusPill } from "@/components/admin/ui";
import { formatDate, formatDzd, hasAccess, requireAdminActor } from "../../_lib";

export const dynamic = "force-dynamic";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ customerId: string }>;
}) {
  const actor = await requireAdminActor();
  if (!hasAccess(actor, "customers", "read", actor.primaryBranchId)) {
    return <AccessDenied title="Customer detail" />;
  }
  const { customerId } = await params;
  if (!z.uuid().safeParse(customerId).success) notFound();
  let customer: Awaited<ReturnType<typeof getCustomerDetail>>;
  try {
    customer = await getCustomerDetail(customerId);
  } catch (error) {
    if (error instanceof CustomerNotFoundError) notFound();
    throw error;
  }

  const riskFlag = calculateCustomerRiskFlag(customer.orders);
  const rows = customer.orders.map((order) => ({
    id: order.id,
    code: order.publicCode,
    status: order.status.replaceAll("_", " "),
    total: formatDzd(order.totalDzd),
    created: formatDate(order.createdAt),
  }));

  return (
    <>
      <PageHeader
        eyebrow="Operations / Relationships / Customer"
        title={customer.fullName}
        description="Branch-scoped customer history and advisory-only order signals."
        action={<Link className="button button-secondary" href="/admin/customers">Back to customers</Link>}
      />
      <Notice tone="warning">
        Risk signals are advisory only. They never block, reject or restrict a customer.
      </Notice>
      <section className="panel">
        <div className="panel-heading">
          <div><h2>Customer profile</h2><p>{customer.phoneE164}</p></div>
          <StatusPill tone={riskFlag === "REVIEW" ? "amber" : "green"}>
            {riskFlag === "REVIEW" ? "Review advised" : "No advisory"}
          </StatusPill>
        </div>
        <div className="panel-body">
          <p>Advisory threshold: at least 3 of the 20 most recent visible orders, with at least 60% marked no-answer or cancelled.</p>
          {customer.email && <p>{customer.email}</p>}
        </div>
      </section>
      <section className="panel" style={{ marginTop: 16 }}>
        <div className="panel-heading"><div><h2>Recent orders</h2><p>Up to 20 orders in your authorized branch scope</p></div></div>
        <DataTable
          rows={rows}
          columns={[
            { key: "code", label: "Order", render: (row) => <Link className="inline-link" href={`/admin/orders/${row.id}`}>{row.code}</Link> },
            { key: "status", label: "Status" },
            { key: "total", label: "Total" },
            { key: "created", label: "Created" },
          ]}
        />
      </section>
      {customer.notes && customer.notes.length > 0 && (
        <section className="panel" style={{ marginTop: 16 }}>
          <div className="panel-heading"><div><h2>Customer notes</h2></div></div>
          <div className="panel-body">
            {customer.notes.map((note) => <p key={`${note.createdAt.toISOString()}-${note.body}`}>{formatDate(note.createdAt)} · {note.body}</p>)}
          </div>
        </section>
      )}
    </>
  );
}
