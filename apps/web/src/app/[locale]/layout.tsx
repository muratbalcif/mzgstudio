import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { isLocale, locales, siteUrl } from "../../lib/site";
import { websiteSettings } from "../../data/publication";
import { FirstPartyAnalytics } from "../../components/first-party-analytics";
import { Organization } from "../../lib/seo";
import "../fonts.css";
import { themeScript } from "../../lib/theme";
import "../globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  icons: { icon: websiteSettings?.favicon || "/mzg-icon.svg" },
  verification: { google: websiteSettings?.searchConsole || process.env.GOOGLE_SITE_VERIFICATION },
};

export const dynamicParams = false;
export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const { common, catalog, legal, system, form } = await getMessages({ locale });
  return <html lang={locale} suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
    <body>
      <Organization />
      <NextIntlClientProvider locale={locale} messages={{ common, catalog, legal, system, form }}>{children}</NextIntlClientProvider>
    </body>
  </html>;
}
