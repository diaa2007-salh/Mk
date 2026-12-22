import Link from "next/link";
import { getDashboardMetrics } from "@/modules/admin/service";
import { listOrders } from "@/modules/orders/service";
import { listBranchInventory, listBranches } from "@/modules/inventory/service";
import { EmptyState, PageHeader, StatusPill } from "@/components/admin/ui";
import { formatDzd, formatDate, hasAccess, requireAdminActor } from "./_lib";

export const dynamic = "force-dynamic";

export default async function AdminDashboard() {
  const actor = await requireAdminActor();
  const ordersAllowed = hasAccess(actor, "orders", "read", actor.primaryBranchId);
  const inventoryAllowed = hasAccess(actor, "inventory", "read", actor.primaryBranchId);
  const financeAllowed = hasAccess(actor, "finance", "read", actor.primaryBranchId);
  const customerNamesAllowed = hasAccess(actor, "orders", "customer.read", actor.primaryBranchId);
  const metrics = ordersAllowed ? await getDashboardMetrics() : null;
  const recentOrders = ordersAllowed ? await listOrders({ limit: 6 }) : [];
  const visibleBranches = inventoryAllowed ? await listBranches() : [];
  const inventoryBranches =
    actor.roleKey === "OWNER" || actor.permissions.includes("branches.cross_access")
      ? visibleBranches
      : visibleBranches.filter((branch) => branch.id === actor.primaryBranchId);
  const branchInventory = inventoryAllowed
    ? await Promise.all(inventoryBranches.map(async (branch) => ({
        branch,
        levels: await listBranchInventory(branch.id),
      })))
    : [];
  const lowStock = branchInventory.flatMap(({ branch, levels }) =>
    levels.filter((level) => level.quantity <= 3).map((level) => ({ ...level, branchName: branch.name })),
  ).slice(0, 5);
  const ordersToday = metrics
    ? Object.values(metrics.orderCounts).reduce((sum, count) => sum + count, 0)
    : 0;
  const collected = metrics?.collectedRevenueDzd ?? null;

  return (
    <>
      <PageHeader eyebrow="Operations / Overview" title="Good morning" description="Your branch operations at a glance. Review today's order flow and stock signals." />
      <div className="metric-grid">
        <article className="metric-card"><div className="metric-label">Orders today <span className="metric-icon">▤</span></div><div className="metric-value">{metrics ? ordersToday : "—"}</div><div className="metric-foot">Orders created today</div></article>
        {/* Booked sales are confirmed order value as defined by the orders service; they are not cash collected. */}
        <article className="metric-card"><div className="metric-label">Booked sales <span className="metric-icon">↗</span></div><div className="metric-value">{metrics ? formatDzd(metrics.bookedSalesDzd) : "—"}</div><div className="metric-foot">Confirmed order value today</div></article>
        {/* Collected revenue is settled COD cash only and is never inferred from booked order value. */}
        <article className="metric-card"><div className="metric-label">Collected revenue <span className="metric-icon">◉</span></div><div className="metric-value">{financeAllowed && collected !== null ? formatDzd(collected) : "—"}</div><div className="metric-foot">{financeAllowed ? "Reconciled COD receipts today" : "Finance permission required"}</div></article>
        <article className="metric-card"><div className="metric-label">Low stock signals <span className="metric-icon">⌁</span></div><div className="metric-value">{inventoryAllowed ? lowStock.length : "—"}</div><div className="metric-foot">Variants with 3 units or fewer</div></article>
      </div>
      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-heading"><div><h2>Recent orders</h2><p>Latest activity from the order service</p></div><Link className="inline-link" href="/admin/orders">All orders →</Link></div>
          {recentOrders.length ? (
            <div className="table-scroll"><table className="admin-table"><thead><tr><th>Order</th><th>Customer</th><th>Amount</th><th>Status</th><th>Received</th></tr></thead>
              <tbody>{recentOrders.map((order) => <tr key={order.id}><td><Link className="inline-link" href={`/admin/orders/${order.id}`}>{order.publicCode}</Link></td><td>{customerNamesAllowed ? order.customerName : "Restricted"}</td><td>{formatDzd(order.totalDzd)}</td><td><StatusPill tone={order.status === "CANCELLED" ? "red" : order.status === "DELIVERED" ? "green" : "amber"}>{order.status.replaceAll("_", " ")}</StatusPill></td><td>{formatDate(order.createdAt)}</td></tr>)}</tbody>
            </table></div>
          ) : <EmptyState title={ordersAllowed ? "No recent orders" : "Orders are restricted"}>{ordersAllowed ? "New orders in your branch scope will appear here." : "Your current role does not allow access to order data."}</EmptyState>}
        </section>
        <section className="panel">
          <div className="panel-heading"><div><h2>Stock watch</h2><p>Items that may need replenishment</p></div><Link className="inline-link" href="/admin/inventory">Inventory →</Link></div>
          {lowStock.length ? <div className="panel-body">{lowStock.map((item) => <div className="stock-watch-row" key={`${item.id}-${item.branchName}`}><div><strong>{item.variant.product.nameFr}</strong><small>{item.variant.sku} · {item.branchName}</small></div><StatusPill tone={item.quantity === 0 ? "red" : "amber"}>{item.quantity} left</StatusPill></div>)}</div> : <EmptyState title={inventoryAllowed ? "Stock looks healthy" : "Inventory restricted"}>{inventoryAllowed ? "No low-stock variants were found for your branch." : "You do not have inventory visibility."}</EmptyState>}
        </section>
      </div>
    </>
  );
}
