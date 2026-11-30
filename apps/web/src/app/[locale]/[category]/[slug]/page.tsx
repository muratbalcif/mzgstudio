import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { CatalogShell } from "../../../../components/catalog-shell";
import { ProductDetail } from "../../../../components/products/ProductDetail";
import { getProduct, publishedProducts } from "../../../../data/products";
import { platformNames } from "../../../../lib/catalog-copy";
import { Breadcrumbs, JsonLd, pageMetadata } from "../../../../lib/seo";
import { isLocale, siteUrl } from "../../../../lib/site";
import { categories } from "../../../../types/product";

type Props = PageProps<"/[locale]/[category]/[slug]">;

export const dynamicParams = false;

export function generateStaticParams() {
  return publishedProducts.map(({ category, slug }) => ({ category, slug }));
}

async function resolve({ params }: Props) {
  const { locale, category: segment, slug } = await params;
  const category = categories.find((value) => value === segment);
  const product = category && getProduct(category, slug);
  if (!category || !product || !isLocale(locale)) notFound();
  return { locale, category, product, path: `/${category}/${slug}` };
}

export async function generateMetadata(props: Props) {
  const { locale, product, path } = await resolve(props);
  const value = pageMetadata(locale, path, product.seo?.title?.[locale] || product.name, product.seo?.description?.[locale] || product.description[locale], product.seo?.image || `/og/${product.slug}/image.png`);
  if (product.seo?.canonical) value.alternates = {...value.alternates,canonical:product.seo.canonical};
  if (product.seo?.noindex) value.robots = {index:false,follow:true};
  return value;
}

export default async function Page(props: Props) {
  const { locale, category, product, path } = await resolve(props);
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "catalog" });
  const system = await getTranslations({ locale, namespace: "system" });
  const structured = {
    "@context": "https://schema.org",
    "@type": ["SoftwareApplication", product.category === "games" ? "VideoGame" : product.category === "web" ? "WebApplication" : "MobileApplication"],
    applicationCategory: product.category === "games" ? "GameApplication" : undefined,
    publisher: { "@id": new URL("/#organization", siteUrl).href },
    name: product.name,
    description: product.description[locale],
    inLanguage: locale,
    ...(product.platforms.length && { operatingSystem: product.platforms.map((platform) => platformNames[platform]) }),
    ...(siteUrl && { url: new URL(`/${locale}${path}`, siteUrl).href }),
    ...(siteUrl && product.screenshots.length && { screenshot: product.screenshots.map(({ src }) => new URL(src, siteUrl).href) }),
    ...(product.features[locale].length && { featureList: product.features[locale] }),
    ...(Object.keys(product.storeLinks).length && { installUrl: Object.values(product.storeLinks) }),
    ...(product.website && { sameAs: product.website }),
  };
  return <CatalogShell locale={locale} localePath={path}>
    <JsonLd value={structured} />
    <Breadcrumbs items={[
      { href: `/${locale}`, label: system("home") },
      { href: `/${locale}/${category}`, label: t(`categories.${category}`) },
      { href: `/${locale}${path}`, label: product.name },
    ]} />
    <ProductDetail product={product} locale={locale} />
  </CatalogShell>;
}
