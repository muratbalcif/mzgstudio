import { useTranslations } from "next-intl";
import Link from "next/link";
import { ArrowDown, ArrowUpRight, Code2, Compass, Gamepad2, Layers3, Mail, Rocket, Smartphone, Workflow } from "lucide-react";
import { websiteSettings } from "../data/publication";
import { ContactForm } from "./contact-form";
import { getProducts, publishedProducts } from "../data/products";
import { categories, type Locale } from "../types/product";
import { Badge, ButtonLink, Card, Mark, SectionHeader } from "./design";
import { Entrance } from "./entrance";
import { ProductGrid } from "./products/ProductGrid";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

const serviceIcons = [Smartphone, Workflow, Code2, Gamepad2];
const serviceSlugs = ["android-development", "mobile-modernization", "backend-integration", "technical-consulting"];
const processIcons = [Compass, Layers3, Rocket];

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
              <ButtonLink href="#contact">{t("talk")}<ArrowUpRight size={17} aria-hidden /></ButtonLink>
              <ButtonLink variant="secondary" href="#work">{t("explore")}<ArrowDown size={16} aria-hidden /></ButtonLink>
            </div>
          </Entrance>
          <HeroArtwork />
        </div>
      </section>

      <section className="wrap services-preview" id="services" aria-labelledby="client-services-title">
        <div className="services-preview-heading">
          <div>
            <Badge>{t("services")}</Badge>
            <h2 id="client-services-title">{t("serviceTitle")}</h2>
            <p>{t("contactText")}</p>
          </div>
          <ButtonLink variant="secondary" href="#contact">{t("talk")}<ArrowUpRight size={16} aria-hidden /></ButtonLink>
        </div>
        <div className="services-grid">
          {(websiteSettings?.services?.[locale]?.map((service) => [service.title, service.description] as const) ?? t.raw("offerings") as [string, string][]).map(([title, description], index) => {
            const Icon = serviceIcons[index % serviceIcons.length];
            return <Card key={title} className="service-card"><Icon size={24} aria-hidden /><h3><Link href={`/${locale}/services/${serviceSlugs[index]}`}>{title}<ArrowUpRight size={15} aria-hidden /></Link></h3><p>{description}</p></Card>;
          })}
        </div>
      </section>

      <section className="wrap process-preview" aria-labelledby="process-title">
        <div className="process-heading">
          <div>
            <Badge>{t("process")}</Badge>
            <h2 id="process-title">{t("processTitle")}</h2>
            <p>{t("processIntro")}</p>
          </div>
          <ButtonLink variant="secondary" href="#contact">{t("talk")}<ArrowUpRight size={16} aria-hidden /></ButtonLink>
        </div>
        <ol className="process-steps">
          {(t.raw("processSteps") as [string, string, string][]).map(([number, title, description], index) => {
            const Icon = processIcons[index];
            return <li className="process-step" key={number}>
              <div className="process-step-top"><span>{number}</span><Icon size={22} aria-hidden /></div>
              <h3>{title}</h3>
              <p>{description}</p>
            </li>;
          })}
        </ol>
      </section>

      <section className="wrap featured-showcase" aria-labelledby="featured-showcase-title">
        <div className="featured-showcase-heading">
          <div>
            <Badge>{catalog("featured")}</Badge>
            <h2 id="featured-showcase-title">{t("featuredTitle")}</h2>
            <p>{t("featuredIntro")}</p>
          </div>
          <Link className="button button-secondary" href={`/${locale}/portfolio`}>{t("allProducts")}<ArrowUpRight size={16} aria-hidden /></Link>
        </div>
        <ProductGrid products={publishedProducts.filter((product) => product.featured)} locale={locale} />
      </section>

      <div className="wrap work" id="work">
        {categories.map((category, index) => {
          const available = getProducts(category);
          const preview = available.filter((product) => !product.featured).slice(0, 3);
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
          <div>
            <SectionHeader id="studio-title" label={t("about")} title={t("aboutTitle")} />
            <p className="studio-copy">{t("aboutText")}</p>
          </div>
          <div className="experience-card">
            <p className="badge">{locale === "tr" ? "KURUCUNUN DENEYİMİ" : "FOUNDER'S EXPERIENCE"}</p>
            <h3>{locale === "tr" ? "Kurumsal mobil ürünlerden bağımsız dijital ürünlere." : "From enterprise mobile products to independent digital products."}</h3>
            <p>{locale === "tr"
              ? "Murat Balcı; mobil uygulama geliştirme, Android mühendisliği ve dijital ürün geliştirme alanlarında deneyim sahibidir. Kurumsal proje deneyimleri, gizlilik ve paylaşım izinleri çerçevesinde ele alınır."
              : "Murat Balcı brings experience in mobile application development, Android engineering and digital product delivery. Enterprise project experience is presented only within confidentiality and reference permissions."}</p>
            <ul>
              <li>Android · Kotlin · Java · Jetpack Compose</li>
              <li>React Native · Mobile Architecture · API Integration</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="wrap contact" id="contact" aria-labelledby="contact-title">
        <div className="contact-panel">
          <div className="contact-intro"><Mail size={24} aria-hidden /><SectionHeader id="contact-title" title={t("contactTitle")} description={t("contactText")} /></div>
          {process.env.NEXT_PUBLIC_API_ORIGIN && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
            ? <ContactForm apiOrigin={process.env.NEXT_PUBLIC_API_ORIGIN} siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY} defaultOpen />
            : <p className="contact-unavailable">{locale === "tr" ? "İletişim formu şu anda kullanılamıyor. Lütfen daha sonra tekrar deneyin." : "The contact form is currently unavailable. Please try again later."}</p>}
        </div>
      </section>
    </main>
    <SiteFooter locale={locale} />
  </>;
}
