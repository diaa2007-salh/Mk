import { TrackingForm } from "@/components/storefront/storefront-interactions";
import { messages } from "@/lib/i18n";
import { requireLocale } from "@/lib/i18n/server";

export default async function TrackingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: value } = await params;
  const locale = requireLocale(value);
  const t = messages[locale];
  return (
    <main className="content-page">
      <p className="eyebrow">{t.customerCare}</p>
      <h1>{t.trackingTitle}</h1>
      <p className="content-copy">{t.trackingBody}</p>
      <TrackingForm t={t} />
    </main>
  );
}
