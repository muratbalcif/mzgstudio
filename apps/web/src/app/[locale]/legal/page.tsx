import { getTranslations, setRequestLocale } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CatalogShell } from "../../../components/catalog-shell";
import { Card, SectionHeader } from "../../../components/design";
import { getLegalDocument, legalProducts } from "../../../data/legal";
import { legalKinds } from "../../../data/legal/types";
import { pageMetadata } from "../../../lib/seo";
import { isLocale } from "../../../lib/site";

export async function generateMetadata({ params }: PageProps<"/[locale]/legal">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: "legal" });
  return pageMetadata(locale, "/legal", t("title"), t("intro"));
}

export default async function LegalCenter({ params }: PageProps<"/[locale]/legal">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "legal" });
  return <CatalogShell locale={locale} localePath="/legal">
    <header className="catalog-heading"><h1>{t("title")}</h1><p className="hero-copy">{t("intro")}</p></header>
    <div className="legal-grid">
      {legalProducts.map(({ slug, name }) => <Card className="legal-card" key={slug}>
        <h2>{name}</h2>
        <ul>{legalKinds.filter((kind) => getLegalDocument(slug, kind)).map((kind) => <li key={kind}><Link href={`/${locale}/legal/${slug}/${kind}`}>{t(kind)}</Link></li>)}</ul>
      </Card>)}
    </div>
    <section className="detail-section" id="website-analytics"><SectionHeader title={t("website")} description={t("websiteText")} /></section>
  </CatalogShell>;
}
