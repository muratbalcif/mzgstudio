import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Portfolio } from "../../components/portfolio";
import { pageMetadata } from "../../lib/seo";
import { isLocale } from "../../lib/site";

export async function generateMetadata({ params }: PageProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: "common" });
  return pageMetadata(locale, "", t("eyebrow").toLocaleLowerCase(locale), t("intro"));
}

export default async function Home({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return <Portfolio locale={locale} />;
}
