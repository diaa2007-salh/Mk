import { messages } from "@/lib/i18n";
import { requireLocale } from "@/lib/i18n/server";

export default async function FaqPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: value } = await params;
  const locale = requireLocale(value);
  const t = messages[locale];
  return (
    <main className="content-page">
      <p className="eyebrow">{t.customerCare}</p>
      <h1>{t.faqTitle}</h1>
      <div className="content-copy">
        {[1, 2, 3].map((number) => (
          <section className="faq-item" key={number}>
            <h2>{t[`faqQuestion${number}` as keyof typeof t]}</h2>
            <p>{t[`faqAnswer${number}` as keyof typeof t]}</p>
          </section>
        ))}
      </div>
    </main>
  );
}
