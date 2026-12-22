import { listShippingConfiguration } from "@/modules/shipping/service";
import { AccessDenied } from "@/components/admin/access-denied";
import { Notice, PageHeader, StatusPill } from "@/components/admin/ui";
import { hasAccess, requireAdminActor } from "../_lib";
import { ShippingRateManager } from "@/components/admin/workflows";

export const dynamic = "force-dynamic";

export default async function ShippingPage() {
  const actor = await requireAdminActor();
  if (!hasAccess(actor, "shipping", "manage", actor.primaryBranchId)) {
    return <AccessDenied title="Shipping rates" />;
  }
  const { wilayas, communes, rates } = await listShippingConfiguration();
  return (
    <>
      <PageHeader
        eyebrow="Operations / Shipping"
        title="Shipping rates"
        description="Configure validated wilaya/commune delivery rates separately from official geographic data."
      />
      <Notice>
        Pickup is free and has no ShippingRate row. HOME and STOP_DESK rates must be added for authoritative wilaya/commune combinations.
      </Notice>
      <ShippingRateManager wilayas={wilayas} communes={communes} rates={rates} />
      <section className="panel">
        <div className="panel-heading"><div><h2>Active configuration</h2><p>{rates.length} rate rows</p></div></div>
        <div className="table-scroll">
          <table className="admin-table">
            <thead><tr><th>Wilaya</th><th>Commune</th><th>Method</th><th>Price</th><th>Estimate</th><th>Status</th></tr></thead>
            <tbody>
              {rates.map((rate) => {
                const wilaya = wilayas.find((entry) => entry.id === rate.wilayaId);
                const commune = communes.find((entry) => entry.id === rate.communeId);
                return (
                  <tr key={rate.id}>
                    <td>{wilaya?.nameFr ?? rate.wilayaId}</td>
                    <td>{commune?.nameFr ?? "Wilaya-wide"}</td>
                    <td>{rate.deliveryType}</td>
                    <td>{rate.priceDzd} DZD</td>
                    <td>{rate.estimatedDaysMin ?? "—"}–{rate.estimatedDaysMax ?? "—"} days</td>
                    <td><StatusPill tone={rate.isActive ? "green" : "neutral"}>{rate.isActive ? "Active" : "Inactive"}</StatusPill></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
