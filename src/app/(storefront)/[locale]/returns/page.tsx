import { messages } from "@/lib/i18n";
import { requireLocale } from "@/lib/i18n/server";

export default async function ReturnsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: value } = await params;
  const locale = requireLocale(value);
  const t = messages[locale];
  return <main className="content-page"><p className="eyebrow">{t.customerCare}</p><h1>{t.returnsTitle}</h1><div className="content-copy"><p>{t.returnsBody}</p><p>{t.whatsapp}: <a href="https://wa.me/213772945254">0772945254</a></p></div></main>;
}
