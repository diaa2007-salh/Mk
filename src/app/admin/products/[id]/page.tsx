import { notFound } from "next/navigation";
import Link from "next/link";
import { listProductsForAdmin } from "@/modules/catalog/service";
import { AccessDenied } from "@/components/admin/access-denied";
import { Notice, PageHeader, StatusPill } from "@/components/admin/ui";
import { formatDzd, hasAccess, requireAdminActor } from "../../_lib";

export const dynamic = "force-dynamic";

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireAdminActor();
  const { id } = await params;
  if (!hasAccess(actor, "catalog", "read")) return <AccessDenied title="Product detail" />;
  const products = await listProductsForAdmin();
  const product = products.find((candidate) => candidate.id === id);
  if (!product) notFound();
  const canManage = hasAccess(actor, "catalog", "manage");
  const canReadCost = hasAccess(actor, "finance", "read", actor.primaryBranchId);
  return (
    <>
      <PageHeader eyebrow="Catalog / Products / Detail" title={product.nameFr} description={`${product.category?.nameFr ?? "Uncategorized"} · ${product.slug}`} action={canManage ? <Link className="button button-secondary" href={`/admin/products/${product.id}/edit`}>Edit product</Link> : undefined} />
      <Notice>Product details, variant creation, image management and size measurements are available from the edit screen.</Notice>
      <section className="panel"><div className="panel-heading"><div><h2>Product record</h2><p>{product.nameAr}</p></div><StatusPill tone={product.isActive ? "green" : "neutral"}>{product.isActive ? "Active" : "Archived"}</StatusPill></div><div className="panel-body"><ul className="detail-list"><li><span>Slug</span><strong>{product.slug}</strong></li><li><span>Category</span><strong>{product.category?.nameFr ?? "—"}</strong></li><li><span>Variants</span><strong>{product.variants.length}</strong></li></ul></div></section>
      <section className="panel" style={{ marginTop: 16 }}><div className="panel-heading"><div><h2>Variants</h2><p>SKU, size, color and price rows</p></div></div><div className="table-scroll"><table className="admin-table"><thead><tr><th>SKU</th><th>Size</th><th>Color</th><th>Price</th>{canReadCost && <th>Cost</th>}<th>Availability</th></tr></thead><tbody>{product.variants.map((variant) => <tr key={variant.id}><td>{variant.sku}</td><td>{variant.size ?? "—"}</td><td>{variant.color ?? "—"}</td><td>{formatDzd(variant.priceDzd)}</td>      {canReadCost && <td>{typeof variant.costDzd === "number" ? formatDzd(variant.costDzd) : "Restricted"}</td>}<td>{variant.isActive ? "Active" : "Archived"}</td></tr>)}</tbody></table></div></section>
    </>
  );
}
