import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCartButton, ProductColorProvider, ProductGallery, SizeChart } from "@/components/storefront/storefront-interactions";
import { formatPrice, lowestPrice, productDescription, productName } from "@/components/storefront/catalog";
import { getPublicProduct } from "@/modules/catalog/service";
import { localePath, messages } from "@/lib/i18n";
import { requireLocale } from "@/lib/i18n/server";

export default async function ProductPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale: value, slug } = await params;
  const locale = requireLocale(value);
  const product = await getPublicProduct(slug);
  if (!product) notFound();
  const t = messages[locale];
  const name = productName(product, locale);
  const image = product.images[0];
  const variants = product.variants.map(({ id, size, color, colorCode, stockByBranch }) => ({ id, size, color, colorCode, stockByBranch }));
  const imageByColor = Object.fromEntries(product.images.flatMap((item) =>
    item.colorCode ? [[item.colorCode, item.url]] : [],
  ));
  return (
    <ProductColorProvider>
    <main className="product-detail">
      <ProductGallery
        images={product.images.map((item) => ({
          url: item.url,
          alt: (locale === "ar" ? item.altAr : item.altFr) ?? name,
          colorCode: item.colorCode,
        }))}
        name={name}
        imageLabel={t.imageView}
      />
      <section className="product-information">
        <p className="breadcrumb"><Link href={localePath(locale)}>{t.home}</Link>{product.category && <> / <Link href={localePath(locale, `collections/${product.category.slug}`)}>{locale === "ar" ? product.category.nameAr : product.category.nameFr}</Link></>}</p>
        <p className="eyebrow">{t.product}</p>
        <h1>{name}</h1>
        {product.variants.length > 0 && <strong className="product-price">{t.priceFrom} {formatPrice(lowestPrice(product), locale)}</strong>}
        {productDescription(product, locale) && <p className="product-description">{productDescription(product, locale)}</p>}
        <div className="product-option">
          <div className="option-heading"><strong>{t.variant}</strong><SizeChart t={t} rows={product.sizeChart} locale={locale} /></div>
          <AddToCartButton
            slug={product.slug}
            name={name}
            imageUrl={image?.url ?? ""}
            imageByColor={imageByColor}
            variants={variants}
            t={t}
          />
        </div>
        <a className="whatsapp-link" href="https://wa.me/213772945254" target="_blank" rel="noreferrer">{t.whatsapp} · 0772945254</a>
      </section>
    </main>
    </ProductColorProvider>
  );
}
