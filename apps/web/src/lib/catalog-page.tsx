import { getTranslations, setRequestLocale } from "next-intl/server";
import { pageMetadata } from "./seo";
import { notFound } from "next/navigation";
import { CatalogShell } from "../components/catalog-shell";
import { ProductFilters } from "../components/products/ProductFilters";
import { getProducts } from "../data/products";
import { isLocale } from "./site";
import type { Category, Product, ProductPreview } from "../types/product";

type CategoryProps = { params: Promise<{ locale: string }> };

function preview({ slug, name, category, description, features, icon, platforms, featured, theme, customIcon, storeListings }: Product): ProductPreview {
  return {
    slug, name, category, description, features, icon, platforms, featured, theme, customIcon,
    storeListings: Object.fromEntries(Object.entries(storeListings ?? {}).map(([store, listing]) => [store, { name: listing.name, icon: listing.icon }])),
  };
}

export function categoryPage(category: Category) {
  return {
    async generateMetadata({ params }: CategoryProps) {
      const { locale } = await params;
      if (!isLocale(locale)) notFound();
      const t = await getTranslations({ locale, namespace: "catalog" });
      return pageMetadata(locale, `/${category}`, t(`categories.${category}`), t(`descriptions.${category}`));
    },
    async Page({ params }: CategoryProps) {
      const { locale } = await params;
      if (!isLocale(locale)) notFound();
      const t = await getTranslations({ locale, namespace: "catalog" });
      setRequestLocale(locale);
      return <CatalogShell locale={locale} localePath={`/${category}`}>
        <header className="catalog-heading"><h1>{t(`categories.${category}`)}</h1><p className="hero-copy">{t(`descriptions.${category}`)}</p></header>
        <ProductFilters products={getProducts(category).map(preview)} locale={locale} category={category} />
      </CatalogShell>;
    },
  };
}
