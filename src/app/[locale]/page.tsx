import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Portfolio } from "../../components/portfolio";
import { copy } from "../../lib/copy";
import { isLocale, siteUrl } from "../../lib/site";

export async function generateMetadata({ params }: PageProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const title = `MZG Studio | ${copy[locale].eyebrow.toLocaleLowerCase(locale)}`;
  const description = copy[locale].intro;
  return {
    title,
    description,
    icons: { icon: "/mzg-icon.svg" },
    ...(siteUrl && {
      metadataBase: new URL(siteUrl),
      alternates: { canonical: `/${locale}`, languages: { en: "/en", tr: "/tr", "x-default": "/en" } },
    }),
    openGraph: { title, description, siteName: "MZG Studio", type: "website", locale: locale === "tr" ? "tr_TR" : "en_US", ...(siteUrl && { url: `/${locale}` }) },
    twitter: { card: "summary", title, description },
  };
}

export default async function Home({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <Portfolio locale={locale} />;
}
