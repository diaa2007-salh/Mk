import Link from "next/link";
import { listProductsForAdmin } from "@/modules/catalog/service";
import { AccessDenied } from "@/components/admin/access-denied";
import { DataTable } from "@/components/admin/data-table";
import { PageHeader, StatusPill } from "@/components/admin/ui";
import { hasAccess, requireAdminActor } from "../_lib";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const actor = await requireAdminActor();
  if (!hasAccess(actor, "catalog", "read")) return <AccessDenied title="Products" />;
  const canManage = hasAccess(actor, "catalog", "manage");
  const products = await listProductsForAdmin();
  const rows = products.map((product) => ({
    id: product.id, name: product.nameFr, nameAr: product.nameAr, sku: product.variants[0]?.sku ?? "—",
    category: product.category?.nameFr ?? "Uncategorized", variants: product.variants.length,
    price: product.variants.length ? `${Math.min(...product.variants.map((variant) => variant.priceDzd)).toLocaleString("fr-DZ")} DZD` : "—",
    status: product.isActive ? "Active" : "Archived", href: `/admin/products/${product.id}`,
  }));
  return (
    <>
      <PageHeader eyebrow="Catalog / Products" title="Products" description="Manage product records, their variant matrix and storefront availability." action={canManage ? <Link className="button button-primary" href="/admin/products/new">＋ New product</Link> : undefined} />
      <div className="panel"><div className="panel-heading"><div><h2>Product catalog</h2><p>Showing up to 100 recently updated products</p></div></div><DataTable rows={rows} searchPlaceholder="Search product, SKU or category…" columns={[
        { key: "name", label: "Product", render: (row) => <Link className="inline-link" href={row.href}>{row.name}</Link> },
        { key: "sku", label: "Sample SKU" }, { key: "category", label: "Category" }, { key: "variants", label: "Variants" }, { key: "price", label: "Starting price" },
        { key: "status", label: "Status", render: (row) => <StatusPill tone={row.status === "Active" ? "green" : "neutral"}>{row.status}</StatusPill> },
      ]} /></div>
    </>
  );
}
