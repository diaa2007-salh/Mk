import { CheckoutForm, CheckoutSummary } from "@/components/storefront/storefront-interactions";
import { messages } from "@/lib/i18n";
import { requireLocale } from "@/lib/i18n/server";

export default async function CheckoutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: value } = await params;
  const locale = requireLocale(value);
  const t = messages[locale];
  return (
    <main className="form-page">
      <p className="eyebrow">{t.cart}</p>
      <h1>{t.checkoutTitle}</h1>
      <div className="checkout-grid">
        <CheckoutForm locale={locale} t={t} />
        <CheckoutSummary t={t} />
      </div>
    </main>
  );
}
