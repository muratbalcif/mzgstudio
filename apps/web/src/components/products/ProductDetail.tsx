import { useTranslations } from "next-intl";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Images, Mail } from "lucide-react";
import { ContactForm } from "../contact-form";
import { getLegalDocument } from "../../data/legal";
import { legalKinds } from "../../data/legal/types";
import { getProducts } from "../../data/products";
import { platformNames } from "../../lib/catalog-copy";
import { contactEmail } from "../../lib/site";
import type { Locale, Product } from "../../types/product";
import { Badge, ButtonLink, Card } from "../design";
import { ProductArtwork } from "./ProductCard";
import { ProductGrid } from "./ProductGrid";
import { ScreenshotGallery } from "./ScreenshotGallery";
import { StoreBadges } from "./StoreBadges";

export function ProductDetail({ product, locale }: { product: Product; locale: Locale }) {
  const t = useTranslations("catalog");
  const legal = useTranslations("legal");
  const documents = legalKinds.filter((kind) => getLegalDocument(product.slug, kind));
  const related = getProducts(product.category).filter(({ slug }) => slug !== product.slug && (!product.related?.length || product.related.includes(slug))).slice(0, 3);
  const listings = [
    { listing: product.storeListings?.appStore, label: "App Store" },
    { listing: product.storeListings?.googlePlay, label: "Google Play" },
  ];
  const hasStoreLinks = Boolean(product.storeLinks.appStore || product.storeLinks.googlePlay);
  return <>
    <Link className="catalog-back" href={`/${locale}/${product.category}`}><ArrowLeft size={16} aria-hidden />{t(`categories.${product.category}`)}</Link>
    <section className="detail-hero" aria-labelledby="product-title">
      <div>
        {product.featured && <Badge>{t("featured")}</Badge>}
        <h1 id="product-title">{product.name}</h1>
        <p className="hero-copy">{product.description[locale]}</p>
        {product.platforms.length > 0 && <ul className="platform-list" aria-label={t("platforms")}>
          {product.platforms.map((platform) => <li key={platform}>{platformNames[platform]}</li>)}
        </ul>}
        {(hasStoreLinks || product.website) && <div className="product-cta">
          <p className="product-cta-label">{hasStoreLinks ? t("downloadApp") : t("exploreProduct")}</p>
          <div className="buttons store-actions" role="group" aria-label={t("productLinks")}>
            <StoreBadges links={product.storeLinks} locale={locale} />
            {product.website && <ButtonLink data-event="website" href={product.website} variant="secondary">{t("website")}<ExternalLink size={15} aria-hidden /></ButtonLink>}
          </div>
        </div>}
        {product.screenshots.length > 0 && <a className="button button-secondary detail-gallery-link" href="#screenshots"><Images size={16} aria-hidden />{t("viewScreenshots")}</a>}
      </div>
      <Card className="detail-art"><ProductArtwork product={product} cover={product.cover} preload /></Card>
    </section>
    <dl className="detail-facts" aria-label={t("productOverview")}>
      <div><dt>{t("productType")}</dt><dd>{t(`categories.${product.category}`)}</dd></div>
      {product.platforms.length > 0 && <div><dt>{t("platforms")}</dt><dd>{product.platforms.map((platform) => platformNames[platform]).join(" · ")}</dd></div>}
      <div><dt>{t("availability")}</dt><dd>{hasStoreLinks ? t("availableInStore") : product.website ? t("availableOnline") : t("studioProduct")}</dd></div>
    </dl>
    {product.longDescription?.[locale] && <section className="detail-intro" aria-labelledby="overview-title">
      <p className="detail-kicker">{t("productOverview")}</p>
      <h2 id="overview-title">{locale === "tr" ? "Bu ürün ne sunuyor?" : "A closer look"}</h2>
      <p>{product.longDescription[locale]}</p>
    </section>}
    {(product.github || product.video) && <div className="buttons">{product.github && <ButtonLink href={product.github} variant="secondary">GitHub</ButtonLink>}{product.video && <ButtonLink href={product.video} variant="secondary">{locale==="tr"?"Videoyu aç":"Watch video"}</ButtonLink>}</div>}
    <ScreenshotGallery screenshots={product.screenshots} locale={locale} />
    {product.features[locale].length > 0 && <section className="detail-section" aria-labelledby="features-title">
      <h2 id="features-title">{t("features")}</h2>
      <ul className="feature-list">{product.features[locale].map((feature) => <li key={feature}>{feature}</li>)}</ul>
    </section>}
    {listings.some(({ listing }) => listing) && <section className="detail-section store-descriptions" aria-labelledby="store-descriptions">
      <h2 id="store-descriptions">{t("storeDescriptions")}</h2>
      {listings.map(({ listing, label }) => listing && <details className="card" key={label}>
        <summary>{label}<span>{listing.name[locale]}</span></summary>
        <p>{listing.description[locale]}</p>
      </details>)}
    </section>}
    <div className="detail-section">
      <ButtonLink variant="secondary" href={product.support ?? `mailto:${contactEmail}`}>{product.support ? t("support") : t("studioSupport")}<Mail size={17} aria-hidden /></ButtonLink>
    </div>
    {process.env.NEXT_PUBLIC_API_ORIGIN && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && <div className="detail-section"><ContactForm apiOrigin={process.env.NEXT_PUBLIC_API_ORIGIN} siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY} product={product.slug}/></div>}
    {documents.length > 0 && <section className="detail-section" aria-labelledby="product-legal">
      <h2 id="product-legal">{legal("title")}</h2>
      <ul className="legal-subnav">{documents.map((kind) => <li key={kind}><Link href={`/${locale}/legal/${product.slug}/${kind}`}>{legal(kind)}</Link></li>)}</ul>
    </section>}
    {related.length > 0 && <section className="detail-section" aria-labelledby="related-title">
      <h2 id="related-title">{t("related")}</h2>
      <ProductGrid products={related} locale={locale} />
    </section>}
  </>;
}
