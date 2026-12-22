import Link from "next/link";
import { listPublicCategories, listPublicCollections } from "@/modules/catalog/service";
import { ProductCard } from "@/components/storefront/product-card";
import { localePath, messages } from "@/lib/i18n";
import { requireLocale } from "@/lib/i18n/server";

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: value } = await params;
  const locale = requireLocale(value);
  const t = messages[locale];
  const [categories, products] = await Promise.all([
    listPublicCategories(),
    listPublicCollections({ take: 6 }),
  ]);
  const collections = categories.filter((category) => category.slug === "men" || category.slug === "kids");
  return (
    <main>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">{t.heroEyebrow}</p>
          <h1>{t.heroTitle}</h1>
          <p>{t.heroBody}</p>
          <Link className="button button-dark" href={localePath(locale, "collections/men")}>{t.discover}</Link>
        </div>
        <div className="hero-art" role="img" aria-label={t.heroEyebrow}>
          <span className="hero-art-mark" aria-hidden="true">M</span>
        </div>
      </section>
      <section className="section-wrap">
        <div className="section-heading">
          <div><p className="eyebrow">{t.heroEyebrow}</p><h2>{t.chooseCollection}</h2></div>
        </div>
        <div className="category-tiles">
          {collections.map((category) => (
            <Link className={`category-tile ${category.slug === "kids" ? "kids-tile" : ""}`} href={localePath(locale, `collections/${category.slug}`)} key={category.slug}>
              <h2>{locale === "ar" ? category.nameAr : category.nameFr}</h2>
              <span className="text-link">{category.slug === "men" ? t.shopMen : t.shopKids}</span>
            </Link>
          ))}
        </div>
      </section>
      <section className="section-wrap">
        <div className="section-heading">
          <div><p className="eyebrow">{t.featured}</p><h2>{t.newArrivals}</h2><p>{t.newArrivalsSub}</p></div>
          <Link className="text-link" href={localePath(locale, "collections/men")}>{t.viewAll}</Link>
        </div>
        <div className="product-grid">
          {products.slice(0, 3).map((product) => <ProductCard key={product.slug} product={product} locale={locale} t={t} />)}
        </div>
      </section>
    </main>
  );
}
