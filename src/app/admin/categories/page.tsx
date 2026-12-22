import { listCategoriesForAdmin } from "@/modules/catalog/service";
import { AccessDenied } from "@/components/admin/access-denied";
import { DataTable } from "@/components/admin/data-table";
import { Notice, PageHeader, StatusPill } from "@/components/admin/ui";
import { CategoryManager } from "@/components/admin/workflows";
import { hasAccess, requireAdminActor } from "../_lib";

export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  const actor = await requireAdminActor();
  if (!hasAccess(actor, "catalog", "read")) return <AccessDenied title="Categories" />;
  const canManage = hasAccess(actor, "catalog", "manage");
  const categories = await listCategoriesForAdmin();
  const rows = categories.map((category) => ({ id: category.id, name: category.nameFr, nameAr: category.nameAr, slug: category.slug, sortOrder: category.sortOrder, products: category._count.products, status: category.isActive ? "Active" : "Inactive" }));
  return (
    <>
      <PageHeader eyebrow="Catalog / Taxonomy" title="Categories" description="Keep the catalog navigation organized across the product hierarchy." />
      {canManage && <Notice>Category creation, update and archive actions are saved through the catalog API.</Notice>}
      <div className="panel"><div className="panel-heading"><div><h2>Category tree</h2><p>Arabic and French names · product counts include current associations</p></div></div><DataTable rows={rows} searchPlaceholder="Search category…" columns={[
        { key: "name", label: "Category" }, { key: "nameAr", label: "Arabic label" }, { key: "slug", label: "Slug" }, { key: "sortOrder", label: "Sort order" }, { key: "products", label: "Products" },
        { key: "status", label: "Status", render: (row) => <StatusPill tone={row.status === "Active" ? "green" : "neutral"}>{row.status}</StatusPill> },
      ]} />
      {canManage && <div className="panel-body"><CategoryManager categories={categories.map(({ id, slug, nameAr, nameFr, sortOrder, isActive }) => ({ id, slug, nameAr, nameFr, sortOrder, isActive }))} /></div>}</div>
    </>
  );
}
