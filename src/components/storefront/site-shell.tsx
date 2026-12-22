import Link from "next/link";
import type { Locale, MessageDictionary } from "@/lib/i18n";
import { localePath } from "@/lib/i18n";
import { CartCount } from "@/components/storefront/storefront-interactions";

export function SiteHeader({ locale, t }: { locale: Locale; t: MessageDictionary }) {
  const otherLocale = locale === "ar" ? "fr" : "ar";
  return (
    <>
      <div className="announcement">{t.announcement}</div>
      <header className="site-header">
        <Link className="wordmark" href={localePath(locale)} aria-label={t.home}>
          <span>{t.brand}</span><small>ATELIER</small>
        </Link>
        <nav className="main-nav" aria-label={t.chooseCollection}>
          <Link href={localePath(locale)}>{t.home}</Link>
          <Link href={localePath(locale, "collections/men")}>{t.men}</Link>
          <Link href={localePath(locale, "collections/kids")}>{t.kids}</Link>
          <Link href={localePath(locale, "branches")}>{t.branches}</Link>
        </nav>
        <div className="header-actions">
          <Link className="locale-link" href={localePath(otherLocale)} lang={otherLocale}>{t.language}</Link>
          <Link className="cart-link" data-testid="cart-link" href={localePath(locale, "cart")} aria-label={t.cart}>
            {t.cart}<CartCount />
          </Link>
        </div>
      </header>
    </>
  );
}

export function SiteFooter({ locale, t }: { locale: Locale; t: MessageDictionary }) {
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div>
          <Link className="wordmark footer-wordmark" href={localePath(locale)}>
            <span>{t.brand}</span><small>ATELIER</small>
          </Link>
          <p>{t.footerNote}</p>
        </div>
        <div className="footer-links">
          <strong>{t.customerCare}</strong>
          <Link href={localePath(locale, "delivery")}>{t.deliveryTitle}</Link>
          <Link href={localePath(locale, "returns")}>{t.returnsTitle}</Link>
          <Link href={localePath(locale, "faq")}>{t.faqTitle}</Link>
          <Link href={localePath(locale, "tracking")}>{t.trackOrder}</Link>
        </div>
        <div className="footer-links">
          <strong>{t.branches}</strong>
          <Link href={localePath(locale, "branches")}>{t.branchesTitle}</Link>
          <a href="https://wa.me/213772945254" target="_blank" rel="noreferrer">{t.whatsapp}</a>
        </div>
      </div>
      <div className="footer-bottom">{t.allRights}</div>
    </footer>
  );
}

export function PageFrame({
  locale,
  t,
  children,
}: {
  locale: Locale;
  t: MessageDictionary;
  children: React.ReactNode;
}) {
  return (
    <div className={`storefront storefront-${locale}`} lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <SiteHeader locale={locale} t={t} />
      {children}
      <SiteFooter locale={locale} t={t} />
    </div>
  );
}
