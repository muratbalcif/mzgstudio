import { websiteSettings } from "../data/publication";
import { locales, type Locale } from "../types/product";
export { locales, type Locale };

export const siteUrl = process.env.SITE_URL || "https://mzgstudio.com";
export const contactEmail = websiteSettings?.contactEmail || process.env.CONTACT_EMAIL || "muratbalci269@gmail.com";
export const developerLinks = {
  google: websiteSettings?.developerLinks?.google || process.env.GOOGLE_PLAY_DEVELOPER_URL || "https://play.google.com/store/apps/developer?id=MZG+Labs",
  apple: websiteSettings?.developerLinks?.apple || process.env.APP_STORE_DEVELOPER_URL || "https://apps.apple.com/tr/developer/murat-balci/id6821360796",
};

export function isLocale(value: string): value is Locale {
  return locales.some((locale) => locale === value);
}
