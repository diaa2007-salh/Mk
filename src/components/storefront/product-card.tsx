/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { formatPrice, lowestPrice, productName, type PublicProduct } from "@/components/storefront/catalog";
import type { Locale, MessageDictionary } from "@/lib/i18n";
import { localePath } from "@/lib/i18n";

export function ProductCard({ product, locale, t }: { product: PublicProduct; locale: Locale; t: MessageDictionary }) {
  const image = product.images[0];
  const colors = [...new Set(product.variants.map((variant) => variant.color).filter(Boolean))];
  return (
    <article className="product-card" data-testid="product-card">
      <Link href={localePath(locale, `product/${product.slug}`)} className="product-card-image">
        {image ? (
          <img className="product-cover" src={image.url} alt={(locale === "ar" ? image.altAr : image.altFr) ?? productName(product, locale)} loading="lazy" />
        ) : (
          <span className="product-image-placeholder" aria-hidden="true"><span className="garment-shape" /></span>
        )}
        <span className="product-card-tag">{product.category ? (locale === "ar" ? product.category.nameAr : product.category.nameFr) : t.product}</span>
        <span className="product-card-arrow" aria-hidden="true">↗</span>
      </Link>
      <div className="product-card-info">
        <Link href={localePath(locale, `product/${product.slug}`)} className="product-card-name">{productName(product, locale)}</Link>
        <span>{colors.join(" · ")}</span>
        <strong>{formatPrice(lowestPrice(product), locale)}</strong>
      </div>
    </article>
  );
}
