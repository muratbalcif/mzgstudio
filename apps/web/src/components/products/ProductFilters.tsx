"use client";
import { useTranslations } from "next-intl";

import Link from "next/link";
import { Search } from "lucide-react";
import { useState } from "react";
import { platformNames } from "../../lib/catalog-copy";
import { categories, type Category, type Locale, type ProductPreview } from "../../types/product";
import { ProductGrid } from "./ProductGrid";

function normalize(value: string, locale: Locale) {
  return value.toLocaleLowerCase(locale).normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i");
}

export function ProductFilters({ products, locale, category }: { products: readonly ProductPreview[]; locale: Locale; category: Category }) {
  const [query, setQuery] = useState("");
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const t = useTranslations("catalog");
  const terms = normalize(query.trim(), locale).split(/\s+/);
  const matches = products.filter((product) => {
    const storeNames = Object.values(product.storeListings ?? {}).map((listing) => listing.name[locale]);
    const text = normalize([product.name, ...storeNames, product.description[locale], ...product.features[locale], ...product.platforms.map((platform) => platformNames[platform])].join(" "), locale);
    return terms.every((term) => text.includes(term)) && (!featuredOnly || product.featured);
  });
  const featured = matches.filter((product) => product.featured);
  const other = matches.filter((product) => !product.featured);
  const filtering = query.trim() !== "" || featuredOnly;

  return <>
    <nav className="catalog-tabs" aria-label={t("categoriesLabel")}>
      {categories.map((item) => <Link key={item} href={`/${locale}/${item}`} aria-current={item === category ? "page" : undefined}>{t(`categories.${item}`)}</Link>)}
    </nav>
    <div className="catalog-controls">
      <label className="catalog-search"><Search size={17} aria-hidden /><span className="sr-only">{t("search")}</span>
        <input type="search" value={query} placeholder={t("placeholder")} onChange={(event) => setQuery(event.target.value)} disabled={products.length === 0} />
      </label>
      <label className="catalog-check"><input type="checkbox" checked={featuredOnly} onChange={(event) => setFeaturedOnly(event.target.checked)} disabled={!products.some((product) => product.featured)} />{t("featuredOnly")}</label>
    </div>
    <p role="status" className={matches.length ? "sr-only" : "catalog-empty"}>
      {matches.length || (products.length ? t("empty") : t("unpublished"))}
    </p>
    {!matches.length && filtering && <button className="button button-secondary" onClick={() => { setQuery(""); setFeaturedOnly(false); }}>{t("clear")}</button>}
    {featured.length > 0 && <section className="catalog-group" aria-labelledby="featured-title">
      <h2 id="featured-title">{t("featured")}</h2><ProductGrid products={featured} locale={locale} category={category} />
    </section>}
    {other.length > 0 && <section className="catalog-group" aria-labelledby="other-title">
      <h2 id="other-title">{t("other")}</h2><ProductGrid products={other} locale={locale} category={category} />
    </section>}
  </>;
}
