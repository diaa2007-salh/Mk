import { listCategoriesForAdmin } from "@/modules/catalog/service";
import { AccessDenied } from "@/components/admin/access-denied";
import { Notice, PageHeader } from "@/components/admin/ui";
import { ProductCreateForm } from "@/components/admin/workflows";
import { hasAccess, requireAdminActor } from "../../_lib";

export default async function NewProductPage() {
  const actor = await requireAdminActor();
  if (!hasAccess(actor, "catalog", "manage")) return <AccessDenied title="Create product" />;
  const categories = await listCategoriesForAdmin();
  return (
    <>
      <PageHeader eyebrow="Catalog / Products / New" title="New product" description="Draft the product information and variant setup for the catalog." />
      <Notice>Images and size measurements can be added after creating the product.</Notice>
      <section className="panel"><div className="panel-heading"><div><h2>Product details & first variant</h2><p>Arabic and French names are stored separately</p></div></div><div className="panel-body"><ProductCreateForm categories={categories.map(({ id, nameFr }) => ({ id, nameFr }))} /></div></section>
    </>
  );
}
