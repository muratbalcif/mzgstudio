import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogShell } from "../components/catalog-shell";
import { ProductDetail } from "../components/products/ProductDetail";
import { ProductFilters } from "../components/products/ProductFilters";
import { getProduct, getProducts } from "../data/products";
import { catalogCopy, platformNames } from "./catalog-copy";
import { isLocale, siteUrl } from "./site";
import type { Category, Locale } from "../types/product";

type CategoryProps = { params: Promise<{ locale: string }> };
type ProductProps = { params: Promise<{ locale: string; slug: string }> };

function metadata(locale: Locale, path: string, name: string, description: string, image?: string): Metadata {
  const title = `${name} | MZG Studio`;
  return {
    title, description, icons: { icon: "/mzg-icon.svg" },
    ...(siteUrl && {
      metadataBase: new URL(siteUrl),
      alternates: { canonical: `/${locale}${path}`, languages: { en: `/en${path}`, tr: `/tr${path}`, "x-default": `/en${path}` } },
    }),
    openGraph: {
      title, description, siteName: "MZG Studio", type: "website", locale: locale === "tr" ? "tr_TR" : "en_US",
      ...(siteUrl && { url: `/${locale}${path}`, ...(image && { images: [image] }) }),
    },
    twitter: { card: "summary", title, description, ...(siteUrl && image && { images: [image] }) },
  };
}

export function categoryPage(category: Category) {
  return {
    async generateMetadata({ params }: CategoryProps) {
      const { locale } = await params;
      if (!isLocale(locale)) notFound();
      const t = catalogCopy[locale];
      return metadata(locale, `/${category}`, t.categories[category], t.descriptions[category]);
    },
    async Page({ params }: CategoryProps) {
      const { locale } = await params;
      if (!isLocale(locale)) notFound();
      const t = catalogCopy[locale];
      return <CatalogShell locale={locale} localePath={`/${category}`}>
        <header className="catalog-heading"><h1>{t.categories[category]}</h1><p className="hero-copy">{t.descriptions[category]}</p></header>
        <ProductFilters products={getProducts(category)} locale={locale} category={category} />
      </CatalogShell>;
    },
  };
}

export function detailPage(category: Category) {
  async function resolve({ params }: ProductProps) {
    const { locale, slug } = await params;
    const product = getProduct(category, slug);
    if (!product || !isLocale(locale)) notFound();
    return { locale, product, path: `/${category}/${slug}` };
  }

  return {
    generateStaticParams: () => getProducts(category).map(({ slug }) => ({ slug })),
    async generateMetadata(props: ProductProps) {
      const { locale, product, path } = await resolve(props);
      return metadata(locale, path, product.name, product.description[locale], product.screenshots[0]?.src);
    },
    async Page(props: ProductProps) {
      const { locale, product, path } = await resolve(props);
      const structured = {
        "@context": "https://schema.org",
        "@type": product.category === "games" ? "VideoGame" : product.category === "web" ? "WebApplication" : "MobileApplication",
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
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, "\\u003c") }} />
        <ProductDetail product={product} locale={locale} />
      </CatalogShell>;
    },
  };
}
