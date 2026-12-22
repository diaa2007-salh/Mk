import type { Locale } from "@/lib/i18n";

export type BranchStock = {
  branchId?: string;
  branchCode: string;
  branchName: string;
  quantity: number;
};

export type PublicVariant = {
  id: string;
  size: string | null;
  color: string | null;
  priceDzd: number;
  stockByBranch: BranchStock[];
};

export type PublicProduct = {
  slug: string;
  nameAr: string;
  nameFr: string;
  descriptionAr: string | null;
  descriptionFr: string | null;
  category: { slug: string; nameAr: string; nameFr: string } | null;
  images: { url: string; altAr: string | null; altFr: string | null; sortOrder?: number }[];
  variants: PublicVariant[];
};

export type CartLine = {
  variantId: string;
  quantity: number;
  slug: string;
  name: string;
  size: string;
  color: string;
  imageUrl: string;
};

export function formatPrice(price: number, locale: Locale) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-DZ" : "fr-DZ", {
    style: "currency",
    currency: "DZD",
    maximumFractionDigits: 0,
  }).format(price);
}

export function productName(product: Pick<PublicProduct, "nameAr" | "nameFr">, locale: Locale) {
  return locale === "ar" ? product.nameAr : product.nameFr;
}

export function productDescription(product: Pick<PublicProduct, "descriptionAr" | "descriptionFr">, locale: Locale) {
  return (locale === "ar" ? product.descriptionAr : product.descriptionFr) ?? "";
}

export function categoryName(category: PublicProduct["category"], locale: Locale) {
  if (!category) return "";
  return locale === "ar" ? category.nameAr : category.nameFr;
}

export function lowestPrice(product: Pick<PublicProduct, "variants">) {
  return Math.min(...product.variants.map((variant) => variant.priceDzd));
}
