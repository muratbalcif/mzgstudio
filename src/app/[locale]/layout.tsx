import { notFound } from "next/navigation";
import { isLocale, locales } from "../../lib/site";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import { themeScript } from "../../lib/theme";
import "../globals.css";

export const dynamicParams = false;
export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <html lang={locale} suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
    <body>{children}</body>
  </html>;
}
