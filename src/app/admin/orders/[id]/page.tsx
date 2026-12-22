import { getOrderDetail } from "@/modules/orders/service";
import { listBranches } from "@/modules/inventory/service";
import { OrderWorkflow } from "@/components/admin/workflows";
import { PageHeader, StatusPill } from "@/components/admin/ui";
import { formatDzd, formatDate, hasAccess, requireAdminActor } from "../../_lib";

export const dynamic = "force-dynamic";

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireAdminActor();
  const { id } = await params;
  const order = await getOrderDetail(id);
  const crossBranch = actor.roleKey === "OWNER" || actor.permissions.includes("branches.cross_access");
  const branches = order.allowedActions.confirm
    ? crossBranch
      ? await listBranches()
      : actor.primaryBranchId
        ? [{ id: actor.primaryBranchId, name: "Assigned branch" }]
        : []
    : [];
  const timeline = order.timeline;
  const calls = timeline.filter((event) => event.note?.startsWith("CALL_ATTEMPT:"));
  const notes = timeline.filter((event) => event.note?.startsWith("NOTE:"));

  return (
    <>
      <PageHeader eyebrow="Workspace / Orders / Detail" title={order.publicCode} description={`Created ${formatDate(order.createdAt)} · Fulfillment branch ${order.fulfillmentBranchId ?? "not assigned"}`} />
      <div className="detail-layout">
        <div>
          <section className="panel">
            <div className="panel-heading"><div><h2>Order overview</h2><p>Current state and customer order summary</p></div><StatusPill tone={order.status === "DELIVERED" ? "green" : order.status === "CANCELLED" || order.status === "RETURNED" ? "red" : "amber"}><span data-testid="order-status">{order.status.replaceAll("_", " ")}</span></StatusPill></div>
            <div className="panel-body">
              <ul className="detail-list">
                <li><span>Customer</span><strong>{order.customer.name}</strong></li>
                <li><span>Phone</span><strong>{order.customer.phone}</strong></li>
                {order.customer.address && <li><span>Address</span><strong>{order.customer.address}</strong></li>}
                <li><span>Delivery</span><strong>{order.deliveryType.replaceAll("_", " ")}</strong></li>
                <li><span>Booked order total</span><strong>{formatDzd(order.totalDzd)}</strong></li>
              </ul>
            </div>
          </section>
          <section className="panel" style={{ marginTop: 16 }}>
            <div className="panel-heading"><div><h2>Items</h2><p>{order.items.length} line items</p></div></div>
            <div className="table-scroll"><table className="admin-table"><thead><tr><th>SKU</th><th>Product</th><th>Option</th><th>Qty</th><th>Price</th><th>Line total</th></tr></thead><tbody>
              {order.items.map((item, index) => <tr key={`${item.skuSnapshot}-${index}`}><td>{item.skuSnapshot}</td><td>{item.productNameFr}</td><td>{[item.sizeSnapshot, item.colorSnapshot].filter(Boolean).join(" / ") || "—"}</td><td>{item.quantity}</td><td>{formatDzd(item.unitPriceDzd)}</td><td>{formatDzd(item.lineTotalDzd)}</td></tr>)}
            </tbody></table></div>
          </section>
          <section className="panel" style={{ marginTop: 16 }}>
            <div className="panel-heading"><div><h2>Call attempts & notes</h2><p>Recorded contact history</p></div></div>
            <div className="panel-body">
              {calls.length ? calls.map((call, index) => {
                const [, result, ...note] = (call.note ?? "").split(":");
                return <div className="activity-row" key={`call-${index}`}><strong>Call · {result?.replaceAll("_", " ")}</strong><small>{formatDate(call.createdAt)}</small>{note.length > 0 && <p>{note.join(":")}</p>}</div>;
              }) : <p className="muted">No call attempts recorded.</p>}
              {notes.length ? notes.map((note, index) => <div className="activity-row" key={`note-${index}`}><strong>Internal note</strong><small>{formatDate(note.createdAt)}</small><p>{note.note?.slice("NOTE:".length)}</p></div>) : <p className="muted">No internal notes recorded.</p>}
            </div>
          </section>
        </div>
        <div>
          <section className="panel">
            <div className="panel-heading"><div><h2>Order actions</h2><p>Available for this status and your permissions</p></div></div>
            <div className="panel-body">
              <OrderWorkflow
                orderId={order.id}
                status={order.status}
                fulfillmentBranchId={order.fulfillmentBranchId}
                branches={branches}
                canConfirm={order.allowedActions.confirm}
                canCancel={order.allowedActions.cancel}
                canPrepare={order.allowedActions.prepare}
                canShip={hasAccess(actor, "shipping", "manage", order.fulfillmentBranchId ?? actor.primaryBranchId)}
                canManage={order.allowedActions.manage}
              />
            </div>
          </section>
          <section className="panel" style={{ marginTop: 16 }}>
            <div className="panel-heading"><div><h2>Status timeline</h2><p>Chronological order state changes</p></div></div>
            <div className="panel-body">{timeline.length ? <div className="timeline">{timeline.map((event, index) => <div className="timeline-item" key={`${event.toStatus}-${index}`}><strong>{event.toStatus.replaceAll("_", " ")}</strong><small>{formatDate(event.createdAt)}</small>{event.note && !event.note.startsWith("CALL_ATTEMPT:") && !event.note.startsWith("NOTE:") && <small>{event.note}</small>}</div>)}</div> : <p className="muted">No status changes recorded.</p>}</div>
          </section>
        </div>
      </div>
    </>
  );
}
