import { useTranslations } from "next-intl";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, Code2, Gamepad2, Mail, Smartphone } from "lucide-react";
import { websiteSettings } from "../data/publication";
import { ContactForm } from "./contact-form";
import { getProducts } from "../data/products";
import { contactEmail } from "../lib/site";
import { categories, type Locale } from "../types/product";
import { Badge, ButtonLink, Card, Mark, SectionHeader } from "./design";
import { Entrance } from "./entrance";
import { ProductGrid } from "./products/ProductGrid";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

const serviceIcons = [Smartphone, Gamepad2, Code2];

function HeroArtwork() {
  return <div className="hero-art" aria-hidden="true">
    <div className="art-frame"><span/><span/><span/><span/></div>
    <div className="mark-shadow"><Mark /></div>
    <Mark className="hero-mark" />
  </div>;
}

export function Portfolio({ locale }: { locale: Locale }) {
  const t = useTranslations("common");
  const catalog = useTranslations("catalog");
  return <>
    <a href="#main" className="skip">{t("skip")}</a>
    <SiteHeader locale={locale} />
    <main id="main" tabIndex={-1}>
      <section className="hero">
        <div className="wrap hero-inner">
          <Entrance>
            <Badge>{t("eyebrow")}</Badge>
            <h1>{websiteSettings?.hero?.[locale] ?? <>{t("title")}<br/><strong>{t("highlight")}</strong></>}</h1>
            <p className="hero-copy">{t("intro")}</p>
            <div className="buttons">
              <ButtonLink href="#work">{t("explore")}<ArrowDown size={17} aria-hidden /></ButtonLink>
              <ButtonLink variant="secondary" href="#contact">{t("talk")}<ArrowUpRight size={16} aria-hidden /></ButtonLink>
            </div>
          </Entrance>
          <HeroArtwork />
        </div>
      </section>
      <div className="wrap work" id="work">
        {categories.map((category, index) => {
          const available = getProducts(category);
          const featured = available.filter((product) => product.featured);
          const preview = [...featured, ...available.filter((product) => !product.featured)].slice(0, 3);
          const [title, description] = (t.raw(category === "apps" ? "mobile" : category) as [string, string]);
          return <section key={category} className="work-section" aria-labelledby={category}>
            <div className="work-heading">
              <SectionHeader id={category} label={index === 0 ? t("work") : undefined} title={title} description={description} />
              <Link className="button button-secondary" href={`/${locale}/${category}`}>{catalog(`browse.${category}`)}<ArrowUpRight size={16} aria-hidden /></Link>
            </div>
            {preview.length > 0 && <ProductGrid products={preview} locale={locale} category={category} />}
          </section>;
        })}
      </div>
      <section className="studio" id="studio" aria-labelledby="studio-title">
        <div className="wrap studio-inner">
          <SectionHeader id="studio-title" label={t("about")} title={t("aboutTitle")} />
          <p className="studio-copy">{t("aboutText")}</p>
        </div>
      </section>
      <section className="wrap services" id="services" aria-labelledby="service-title">
        <SectionHeader id="service-title" label={t("services")} title={t("serviceTitle")} />
        <div className="services-grid">
          {(websiteSettings?.services?.[locale]?.map((service) => [service.title, service.description] as const) ?? t.raw("offerings") as [string, string][]).map(([title, description], index) => {
            const Icon = serviceIcons[index % serviceIcons.length];
            return <Card key={title} className="service-card"><Icon size={24} aria-hidden /><h3>{title}</h3><p>{description}</p></Card>;
          })}
        </div>
      </section>
      <section className="wrap contact" id="contact" aria-labelledby="contact-title">
        <div className="contact-panel">
          <div><Mail size={24} aria-hidden /><SectionHeader id="contact-title" title={t("contactTitle")} description={t("contactText")} /></div>
          <div className="contact-actions"><ButtonLink href={`mailto:${contactEmail}`}>{t("email")}<ArrowRight size={17} aria-hidden /></ButtonLink>{process.env.NEXT_PUBLIC_API_ORIGIN && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && <ContactForm apiOrigin={process.env.NEXT_PUBLIC_API_ORIGIN} siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}/>}</div>
        </div>
      </section>
    </main>
    <SiteFooter locale={locale} />
  </>;
}
