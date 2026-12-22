import { ConfirmationResult } from "@/components/storefront/storefront-interactions";
import { messages } from "@/lib/i18n";
import { requireLocale } from "@/lib/i18n/server";

export default async function ConfirmationPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: value } = await params;
  const locale = requireLocale(value);
  const t = messages[locale];
  return (
    <main className="content-page">
      <ConfirmationResult locale={locale} t={t} />
    </main>
  );
}
