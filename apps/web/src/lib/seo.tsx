import { websiteSettings } from "../data/publication";
import type { Metadata } from "next";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { Locale } from "../types/product";
import { developerLinks, siteUrl } from "./site";

export function pageMetadata(locale: Locale, path: string, name: string, description: string, image?: string): Metadata {
  const studioName = websiteSettings?.studioName || "MZG Studio";
  const title = `${name} | ${studioName}`;
  const url = `/${locale}${path}`;
  return {
    title, description,
    alternates: { canonical: url, languages: { en: `/en${path}`, tr: `/tr${path}`, "x-default": `/en${path}` } },
    openGraph: {
      title, description, url, siteName: studioName, type: "website",
      locale: locale === "tr" ? "tr_TR" : "en_US", alternateLocale: [locale === "tr" ? "en_US" : "tr_TR"],
      ...(image && { images: [{ url: image, width: 1200, height: 630, alt: name }] }),
    },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, ...(image && { images: [image] }) },
  };
}

export function JsonLd({ value }: { value: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(value).replace(/</g, "\\u003c") }} />;
}

export function Organization() {
  return <JsonLd value={{
    "@context": "https://schema.org", "@type": "Organization", "@id": new URL("/#organization", siteUrl).href,
    name: websiteSettings?.studioName || "MZG Studio", url: siteUrl, logo: websiteSettings?.logo || new URL("/mzg-icon.svg", siteUrl).href,
    sameAs: Object.values(developerLinks),
  }} />;
}

export function Breadcrumbs({ items }: { items: { href: string; label: string }[] }) {
  const t = useTranslations("system");
  return <>
    <nav className="breadcrumbs" aria-label={t("breadcrumbs")}><ol>
      {items.map(({ href, label }, index) => <li key={href}>
        {index === items.length - 1 ? <span aria-current="page">{label}</span> : <Link href={href}>{label}</Link>}
      </li>)}
    </ol></nav>
    <JsonLd value={{
      "@context": "https://schema.org", "@type": "BreadcrumbList",
      itemListElement: items.map(({ href, label }, index) => ({
        "@type": "ListItem", position: index + 1, name: label, item: new URL(href, siteUrl).href,
      })),
    }} />
  </>;
}
