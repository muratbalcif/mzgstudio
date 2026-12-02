import { getTranslations, setRequestLocale } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LegalMarkdown } from "../../../../../components/legal-markdown";
import { CatalogShell } from "../../../../../components/catalog-shell";
import { getLegalDocument, legalProducts } from "../../../../../data/legal";
import { legalKinds, type LegalKind } from "../../../../../data/legal/types";
import { Breadcrumbs, pageMetadata } from "../../../../../lib/seo";
import { isLocale } from "../../../../../lib/site";

type Props = PageProps<"/[locale]/legal/[slug]/[kind]">;
export const dynamicParams = false;

export function generateStaticParams() {
  return legalProducts.flatMap(({ slug }) => legalKinds.filter((kind) => getLegalDocument(slug, kind)).map((kind) => ({ slug, kind })));
}

async function resolve({ params }: Props) {
  const { locale, slug, kind } = await params;
  const documentKind = legalKinds.find((value) => value === kind);
  const product = legalProducts.find((entry) => entry.slug === slug);
  const doc = documentKind && getLegalDocument(slug, documentKind);
  if (!isLocale(locale) || !product || !doc || !documentKind) notFound();
  return { locale, slug, kind: documentKind, doc, product, path: `/legal/${slug}/${kind}` };
}

export async function generateMetadata(props: Props) {
  const { locale, kind, product, doc, path } = await resolve(props);
  const t = await getTranslations({ locale, namespace: "legal" });
  return pageMetadata(locale, path, `${product.name} · ${t(kind)}`, doc.body[0]?.[locale] ?? doc.review?.[locale] ?? t("intro"));
}

export default async function LegalDocument(props: Props) {
  const { locale, slug, kind, doc, product, path } = await resolve(props);
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "legal" });
  const system = await getTranslations({ locale, namespace: "system" });
  function date(value?: string) {
    if (!value) return t("unconfirmed");
    const full = value.length === 10;
    return <time dateTime={value}>{new Intl.DateTimeFormat(locale, {
      month: "long", year: "numeric", ...(full && { day: "numeric" }), timeZone: "UTC",
    }).format(new Date(`${full ? value : `${value}-01`}T00:00:00Z`))}</time>;
  }
  const documentHref = (item: LegalKind) => `/${locale}/legal/${slug}/${item}`;
  return <CatalogShell locale={locale} localePath={path}>
    <Breadcrumbs items={[
      { href: `/${locale}`, label: system("home") },
      { href: `/${locale}/legal`, label: t("title") },
      { href: `/${locale}${path}`, label: `${product.name} · ${t(kind)}` },
    ]} />
    <article className="legal-document">
      <p className="legal-product">{product.category ? <Link href={`/${locale}/${product.category}/${slug}`}>{product.name}</Link> : product.name}</p>
      <h1>{t(kind)}</h1>
      <dl className="legal-dates">
        <div><dt>{t("version")}</dt><dd>{doc.version}</dd></div>
        <div><dt>{t("updated")}</dt><dd>{date(doc.updated)}</dd></div>
        <div><dt>{t("effective")}</dt><dd>{date(doc.effective)}</dd></div>
        {doc.sourceUpdated && <div><dt>{t("sourceUpdated")}</dt><dd>{date(doc.sourceUpdated)}</dd></div>}
      </dl>
      {doc.body.map((paragraph) => <LegalMarkdown key={paragraph.en} source={paragraph[locale]} />)}
      {doc.review && <aside className="legal-review"><strong>{t("review")}</strong><p>{doc.review[locale]}</p></aside>}
      {doc.sources?.length ? <section className="legal-sources">
        <h2>{t("sources")}</h2><ul>{doc.sources.map(({ href, label }) => <li key={href}><a href={href}>{label[locale]}</a></li>)}</ul>
      </section> : null}
      <nav className="legal-subnav" aria-label={t("navigation")}>
        {legalKinds.filter((item) => item !== kind && getLegalDocument(slug, item)).map((item) => <Link key={item} href={documentHref(item)}>{t(item)}</Link>)}
      </nav>
    </article>
  </CatalogShell>;
}
