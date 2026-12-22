import { ar } from "@/messages/ar";
import { fr } from "@/messages/fr";

export type Locale = "ar" | "fr";
export type MessageDictionary = { [Key in keyof typeof ar]: string };

export const messages = { ar, fr } as const;

export function isLocale(value: string): value is Locale {
  return value === "ar" || value === "fr";
}

export function localePath(locale: Locale, path = "") {
  return `/${locale}${path ? `/${path.replace(/^\/+/, "")}` : ""}`;
}
