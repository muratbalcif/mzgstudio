import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { websiteSettings } from "../../data/publication";
import { Portfolio } from "../../components/portfolio";
import { pageMetadata } from "../../lib/seo";
import { isLocale } from "../../lib/site";

export async function generateMetadata({ params }: PageProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: "common" });
  const seo=websiteSettings?.seo;
  const metadata=pageMetadata(locale, "", seo?.title?.[locale] || t("eyebrow").toLocaleLowerCase(locale), seo?.description?.[locale] || t("intro"), seo?.image);
  if(seo?.canonical)metadata.alternates={...metadata.alternates,canonical:seo.canonical};
  if(seo?.noindex)metadata.robots={index:false,follow:true};
  return metadata;
}

export default async function Home({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return <Portfolio locale={locale} />;
}
