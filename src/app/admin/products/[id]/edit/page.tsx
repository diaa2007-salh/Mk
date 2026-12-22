import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { listProductsForAdmin } from "@/modules/catalog/service";
import { listCategoriesForAdmin } from "@/modules/catalog/service";
import { AccessDenied } from "@/components/admin/access-denied";
import { PageHeader } from "@/components/admin/ui";
import {
  ApiAction,
  ProductEditForm,
  ProductImageManager,
  ProductSizeChartEditor,
  VariantCreateForm,
  VariantEditForm,
} from "@/components/admin/workflows";
import { hasAccess, requireAdminActor } from "../../../_lib";

export const dynamic = "force-dynamic";

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireAdminActor();
  if (!hasAccess(actor, "catalog", "manage")) return <AccessDenied title="Edit product" />;
  const { id } = await params;
  const [products, categories, supplemental] = await Promise.all([
    listProductsForAdmin(),
    listCategoriesForAdmin(),
    prisma.product.findFirst({
      where: { id, deletedAt: null },
      select: { descriptionFr: true, descriptionAr: true, categoryId: true },
    }),
  ]);
  const product = products.find((candidate) => candidate.id === id);
  if (!product) notFound();
  if (!supplemental) notFound();
  const canReadCost = hasAccess(actor, "finance", "read", actor.primaryBranchId);
  const canManageCost = hasAccess(actor, "finance", "manage", actor.primaryBranchId);
  const variants = product.variants.map(({ costDzd, ...variant }) => ({
    ...variant,
    ...(canReadCost ? { costDzd } : {}),
  }));
  const colors = [...new Map(product.variants.flatMap((variant) => {
    const value = variant.colorCode ?? variant.color;
    return value ? [[value, { value, label: variant.color ? `${variant.color} (${value})` : value }] as const] : [];
  })).values()];
  return (
    <>
      <PageHeader eyebrow="Catalog / Products / Edit" title={`Edit ${product.nameFr}`} description={`${product.category?.nameFr ?? "Uncategorized"} · update catalog and variant fields`} action={<ApiAction endpoint="/api/admin/products/archive" payload={{ id: product.id }} label="Archive product" confirmMessage="Archive this product and its variants?" />} />
      <section className="panel"><div className="panel-heading"><div><h2>Product details</h2><p>{product.slug}</p></div></div><div className="panel-body"><ProductEditForm product={{ id: product.id, nameFr: product.nameFr, nameAr: product.nameAr, slug: product.slug, isActive: product.isActive, ...supplemental }} categories={categories.map(({ id: categoryId, nameFr }) => ({ id: categoryId, nameFr }))} /></div></section>
      <section className="panel" style={{ marginTop: 16 }}><div className="panel-heading"><div><h2>Variant matrix</h2><p>{product.variants.length} current variants</p></div></div><div className="panel-body"><VariantEditForm variants={variants} canReadCost={canReadCost} /></div></section>
      <section className="panel" style={{ marginTop: 16 }}><div className="panel-heading"><div><h2>Add variant</h2><p>Create a new SKU, size and color for this product</p></div></div><div className="panel-body"><VariantCreateForm productId={product.id} canManageCost={canManageCost} /></div></section>
      <section className="panel" style={{ marginTop: 16 }}><div className="panel-heading"><div><h2>Size measurement chart</h2><p>Measurements are stored in centimeters per size</p></div></div><div className="panel-body"><ProductSizeChartEditor productId={product.id} initialValue={product.sizeChart} /></div></section>
      <section className="panel" style={{ marginTop: 16 }}><div className="panel-heading"><div><h2>Product images</h2><p>Images can be global or associated with a variant color code</p></div></div><div className="panel-body"><ProductImageManager productId={product.id} images={product.images} colors={colors} /></div></section>
    </>
  );
}
