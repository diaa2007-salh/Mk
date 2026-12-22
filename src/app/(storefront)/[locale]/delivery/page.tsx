import { messages } from "@/lib/i18n";
import { requireLocale } from "@/lib/i18n/server";

export default async function DeliveryPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: value } = await params;
  const locale = requireLocale(value);
  const t = messages[locale];
  return <main className="content-page"><p className="eyebrow">{t.customerCare}</p><h1>{t.deliveryTitle}</h1><div className="content-copy"><p>{t.deliveryBody}</p><p>{t.secureNote}</p></div></main>;
}
