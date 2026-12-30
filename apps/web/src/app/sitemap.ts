import type { MetadataRoute } from "next";
import { getLegalDocument, legalProducts } from "../data/legal";
import { legalKinds } from "../data/legal/types";
import { publishedProducts } from "../data/products";
import { siteUrl } from "../lib/site";
import { categories, locales } from "../types/product";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const serviceSlugs = ["android-development", "mobile-modernization", "backend-integration", "technical-consulting"];
  const paths = ["", "/legal", "/portfolio", ...categories.map((category) => `/${category}`), ...serviceSlugs.map((slug) => `/services/${slug}`), ...publishedProducts.filter(({seo})=>!seo?.noindex).map(({ category, slug }) => `/${category}/${slug}`)];
  const legalPaths = legalProducts.flatMap(({ slug }) => legalKinds.filter((kind) => getLegalDocument(slug, kind)).map((kind) => ({
    path: `/legal/${slug}/${kind}`, lastModified: getLegalDocument(slug, kind)?.updated,
  })));
  return [...paths.map((path) => ({ path, lastModified: undefined })), ...legalPaths].flatMap(({ path, lastModified }) => {
    const languages = Object.fromEntries(locales.map((locale) => [locale, new URL(`/${locale}${path}`, siteUrl).href]));
    return Object.values(languages).map((url) => ({ url, lastModified, alternates: { languages: { ...languages, "x-default": languages.en } } }));
  });
}
