import type { ReactNode } from "react";
import { messages } from "@/lib/i18n";
import { PageFrame } from "@/components/storefront/site-shell";
import { requireLocale } from "@/lib/i18n/server";
import "@/components/storefront/storefront.css";
import { Cairo, Tajawal } from "next/font/google";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  variable: "--font-cairo",
  display: "swap",
});
const tajawal = Tajawal({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "700"],
  variable: "--font-tajawal",
  display: "swap",
});

export default async function StorefrontLayout({
  children,
  params,
}: Readonly<{ children: ReactNode; params: Promise<{ locale: string }> }>) {
  const { locale: requestedLocale } = await params;
const locale = requireLocale(requestedLocale);
return (
  <div className={`${cairo.variable} ${tajawal.variable}`}>
    <PageFrame locale={locale} t={messages[locale]}>{children}</PageFrame>
  </div>
);
}
