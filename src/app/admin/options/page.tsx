import { listProductsForAdmin } from "@/modules/catalog/service";
import { AccessDenied } from "@/components/admin/access-denied";
import { Notice, PageHeader, StatusPill } from "@/components/admin/ui";
import { hasAccess, requireAdminActor } from "../_lib";

export const dynamic = "force-dynamic";

export default async function OptionsPage() {
  const actor = await requireAdminActor();
  if (!hasAccess(actor, "catalog", "read")) return <AccessDenied title="Sizes and colors" />;
  const products = await listProductsForAdmin();
  const variants: Array<{ size: string | null; color: string | null }> =
    products.flatMap((product) =>
      product.variants.map((variant) => ({
        size: variant.size,
        color: variant.color,
      })),
    );
  const sizes = Array.from(new Set(variants.flatMap((variant) => variant.size ? [variant.size] : []))).sort();
  const colors = Array.from(new Set(variants.flatMap((variant) => variant.color ? [variant.color] : []))).sort();
  return (
    <>
      <PageHeader eyebrow="Catalog / Attributes" title="Sizes & colors" description="Review the distinct variant options currently in use by products." />
      <Notice>Sizes and colors are variant attributes, not standalone records. Update them on an existing variant; there is no separate API for creating unused option values.</Notice>
      <div className="dashboard-grid">
        {[{ title: "Sizes", values: sizes }, { title: "Colors", values: colors }].map(({ title, values }) => <section className="panel" key={title}><div className="panel-heading"><div><h2>{title}</h2><p>{values.length} distinct values in current variants</p></div></div><div className="panel-body">{values.length ? <div className="option-chips">{values.map((value) => <span className="option-chip" key={value}>{value}<StatusPill>{variants.filter((variant) => (title === "Sizes" ? variant.size : variant.color) === value).length}</StatusPill></span>)}</div> : <p className="muted">No {title.toLowerCase()} have been recorded yet.</p>}</div></section>)}
      </div>
    </>
  );
}
