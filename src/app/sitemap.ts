import type { MetadataRoute } from "next";
import { publishedProducts } from "../data/products";
import { siteUrl } from "../lib/site";
import { categories, locales } from "../types/product";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  if (!siteUrl) return [];
  const paths = ["", ...categories.map((category) => `/${category}`), ...publishedProducts.map(({ category, slug }) => `/${category}/${slug}`)];
  return paths.flatMap((path) => {
    const languages = Object.fromEntries(locales.map((locale) => [locale, new URL(`/${locale}${path}`, siteUrl).href]));
    return Object.values(languages).map((url) => ({ url, alternates: { languages } }));
  });
}
