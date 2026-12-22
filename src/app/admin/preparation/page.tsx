import Link from "next/link";
import { listPreparationOrders } from "@/modules/orders/service";
import { DataTable } from "@/components/admin/data-table";
import { AccessDenied } from "@/components/admin/access-denied";
import { Notice, PageHeader, StatusPill } from "@/components/admin/ui";
import { ApiAction } from "@/components/admin/workflows";
import { formatDate, hasAccess, requireAdminActor } from "../_lib";

export const dynamic = "force-dynamic";

export default async function PreparationPage() {
  const actor = await requireAdminActor();
  const crossBranch = actor.roleKey === "OWNER" || actor.permissions.includes("branches.cross_access");
  if (!hasAccess(actor, "orders", "prepare", crossBranch ? null : actor.primaryBranchId)) return <AccessDenied title="Preparation center" />;
  const canPrepare = hasAccess(actor, "orders", "prepare", crossBranch ? null : actor.primaryBranchId);
  const canShip = hasAccess(actor, "shipping", "manage", crossBranch ? null : actor.primaryBranchId);
  const orders = await listPreparationOrders();
  const rows = orders.map((order) => ({
    id: order.id, code: order.publicCode, status: order.status,
    lines: order.items.length, units: order.items.reduce((sum, item) => sum + item.quantity, 0),
    items: order.items.map((item) => `${item.skuSnapshot} × ${item.quantity}`).join(", "),
    waiting: order.confirmedAt ? formatDate(order.confirmedAt) : "—", href: `/admin/orders/${order.id}`, action: "",
  }));
  return (
    <>
      <PageHeader eyebrow="Workspace / Fulfillment" title="Preparation center" description="A focused queue for confirmed orders, active picking and parcels ready to hand off." />
      <Notice>Use the per-order actions to advance orders through the fulfillment service. A failed request leaves the order unchanged and displays an error.</Notice>
      <div className="metric-grid">
        {["CONFIRMED", "PREPARING", "READY_TO_SHIP"].map((status) => <div className="metric-card" key={status}><div className="metric-label">{status.replaceAll("_", " ")}<span className="metric-icon">◷</span></div><div className="metric-value">{orders.filter((order) => order.status === status).length}</div><div className="metric-foot">Orders in queue</div></div>)}
        <div className="metric-card"><div className="metric-label">Units to prepare <span className="metric-icon">▧</span></div><div className="metric-value">{orders.reduce((sum, order) => sum + order.items.reduce((units, item) => units + item.quantity, 0), 0)}</div><div className="metric-foot">Across active preparation orders</div></div>
      </div>
      <section className="panel"><div className="panel-heading"><div><h2>Fulfillment queue</h2><p>Sorted by confirmation time</p></div></div><DataTable rows={rows} searchPlaceholder="Search order or SKU…" columns={[
        { key: "code", label: "Order", render: (row) => <Link className="inline-link" href={row.href}>{row.code}</Link> },
        { key: "status", label: "Stage", render: (row) => <StatusPill tone={row.status === "READY_TO_SHIP" ? "green" : row.status === "PREPARING" ? "amber" : "blue"}>{row.status.replaceAll("_", " ")}</StatusPill> },
        { key: "items", label: "Items" }, { key: "lines", label: "Lines" }, { key: "units", label: "Units" }, { key: "waiting", label: "Confirmed" },
        { key: "action", label: "Next step", render: (row) => row.status === "CONFIRMED" && canPrepare
          ? <ApiAction endpoint="/api/admin/orders/status" payload={{ orderId: row.id, toStatus: "PREPARING" }} label="Start preparing" />
          : row.status === "PREPARING" && canPrepare
            ? <ApiAction endpoint="/api/admin/orders/status" payload={{ orderId: row.id, toStatus: "READY_TO_SHIP" }} label="Mark ready" />
            : row.status === "READY_TO_SHIP" && canShip
              ? <ApiAction endpoint="/api/admin/orders/status" payload={{ orderId: row.id, toStatus: "SHIPPED" }} label="Hand to courier" />
              : "—" },
      ]} /></section>
    </>
  );
}
