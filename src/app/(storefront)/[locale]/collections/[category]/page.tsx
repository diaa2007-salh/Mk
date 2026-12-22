import { notFound } from "next/navigation";
import { ProductCard } from "@/components/storefront/product-card";
import { listPublicCategories, listPublicCollections } from "@/modules/catalog/service";
import { messages } from "@/lib/i18n";
import { requireLocale } from "@/lib/i18n/server";

type Props = {
  params: Promise<{ locale: string; category: string }>;
  searchParams: Promise<{ color?: string; size?: string; sort?: string }>;
};

export default async function CollectionPage({ params, searchParams }: Props) {
  const [{ locale: value, category: slug }, query] = await Promise.all([params, searchParams]);
  const locale = requireLocale(value);
  const t = messages[locale];
  const [categories, allProducts] = await Promise.all([
    listPublicCategories(),
    listPublicCollections({ category: slug, take: 48 }),
  ]);
  const category = categories.find((entry) => entry.slug === slug);
  if (!category) notFound();

  const sort = query.sort === "price_asc" || query.sort === "price_desc" ? query.sort : "newest";
  const hasFilters = Boolean(query.color || query.size || sort !== "newest");
  const products = hasFilters
    ? await listPublicCollections({
        category: slug,
        color: query.color,
        size: query.size,
        sort,
        take: 48,
      })
    : allProducts;
  const colors = [...new Set(allProducts.flatMap((product) => product.variants.map((variant) => variant.color).filter((color): color is string => Boolean(color))))];
  const sizes = [...new Set(allProducts.flatMap((product) => product.variants.map((variant) => variant.size).filter((size): size is string => Boolean(size))))];

  return (
    <main>
      <div className="page-heading">
        <p className="eyebrow">{t.collection}</p>
        <h1>{locale === "ar" ? category.nameAr : category.nameFr}</h1>
      </div>
      <section className="collection-layout">
        <form className="filter-panel" method="get" aria-label={t.filters}>
          <h2>{t.filters}</h2>
          <div className="filter-group">
            <label htmlFor="sort-filter">{t.sort}</label>
            <select id="sort-filter" name="sort" defaultValue={sort}>
              <option value="newest">{t.newest}</option>
              <option value="price_asc">{t.priceLow}</option>
              <option value="price_desc">{t.priceHigh}</option>
            </select>
          </div>
          <div className="filter-group">
            <label htmlFor="color-filter">{t.filterColor}</label>
            <select id="color-filter" name="color" defaultValue={query.color ?? ""}>
              <option value="">{t.all}</option>
              {colors.map((color) => <option key={color} value={color}>{color}</option>)}
            </select>
          </div>
          <div className="filter-group">
            <label htmlFor="size-filter">{t.filterSize}</label>
            <select id="size-filter" name="size" defaultValue={query.size ?? ""}>
              <option value="">{t.all}</option>
              {sizes.map((size) => <option key={size} value={size}>{size}</option>)}
            </select>
          </div>
          <button type="submit" className="button button-dark filter-submit">{t.apply}</button>
        </form>
        <div className="collection-results">
          <p className="results-count">{products.length} {t.product}</p>
          {products.length ? (
            <div className="product-grid">
              {products.map((product) => <ProductCard key={product.slug} product={product} locale={locale} t={t} />)}
            </div>
          ) : <p className="no-results">{t.noProducts}</p>}
        </div>
      </section>
    </main>
  );
}
