import Link from "next/link";
import { CartContents } from "@/components/storefront/storefront-interactions";
import { localePath, messages } from "@/lib/i18n";
import { requireLocale } from "@/lib/i18n/server";

export default async function CartPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: value } = await params;
  const locale = requireLocale(value);
  const t = messages[locale];
  return (
    <main className="cart-page">
      <p className="eyebrow">{t.cart}</p>
      <h1>{t.cartTitle}</h1>
      <CartContents locale={locale} t={t} />
      <p><Link className="text-link" href={localePath(locale)}>{t.continueShopping}</Link></p>
    </main>
  );
}
