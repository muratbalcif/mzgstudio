import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { ArrowUpRight, Layers3 } from "lucide-react";
import { CatalogShell } from "../../../components/catalog-shell";
import { ProductGrid } from "../../../components/products/ProductGrid";
import { publishedProducts } from "../../../data/products";
import { Breadcrumbs, pageMetadata } from "../../../lib/seo";
import { isLocale, locales, type Locale } from "../../../lib/site";
import { categories } from "../../../types/product";

const pageCopy: Record<Locale, { eyebrow: string; title: string; intro: string; groupIntro: Record<string, string>; noteTitle: string; note: string }> = {
  en: {
    eyebrow: "SELECTED WORK",
    title: "Digital products, shaped by engineering.",
    intro: "A selection of mobile applications, games and web products developed by MZG Studio. Each product starts with a clear user need and is built with care for usability, reliability and maintainability.",
    groupIntro: { apps: "Mobile applications designed around practical everyday needs.", games: "Focused game experiences built around simple, engaging mechanics.", web: "Digital platforms and tools for teams, educators and communities." },
    noteTitle: "A product-first engineering approach",
    note: "This portfolio highlights MZG Studio’s own products. It is separate from client engagements and does not imply that every product is a commissioned customer project."
  },
  tr: {
    eyebrow: "SEÇİLMİŞ ÇALIŞMALAR",
    title: "Mühendislikle şekillenen dijital ürünler.",
    intro: "MZG Studio tarafından geliştirilen mobil uygulama, oyun ve web ürünlerinden bir seçki. Her ürün; net bir kullanıcı ihtiyacı, kullanılabilirlik, güvenilirlik ve sürdürülebilirlik odağıyla ele alınır.",
    groupIntro: { apps: "Günlük ihtiyaçlara odaklanan mobil uygulamalar.", games: "Basit ve ilgi çekici mekanikler üzerine kurulu oyun deneyimleri.", web: "Ekipler, eğitimciler ve topluluklar için dijital platformlar." },
    noteTitle: "Önce ürün, her aşamada mühendislik",
    note: "Bu portföy MZG Studio’nun kendi ürünlerini sergiler. Müşteri projelerinden ayrı tutulur; listelenen her ürünün müşteri adına yapılmış bir iş olduğu anlamına gelmez."
  }
};

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: PageProps<"/[locale]/portfolio">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const copy = pageCopy[locale];
  return pageMetadata(locale, "/portfolio", copy.title, copy.intro);
}

export default async function PortfolioPage({ params }: PageProps<"/[locale]/portfolio">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "system" });
  const copy = pageCopy[locale];
  return <CatalogShell locale={locale} localePath="/portfolio">
    <Breadcrumbs items={[
      { href: `/${locale}`, label: t("home") },
      { href: `/${locale}/portfolio`, label: locale === "tr" ? "Portföy" : "Portfolio" }
    ]}/>
    <section className="portfolio-intro">
      <div className="portfolio-intro-icon" aria-hidden="true"><Layers3 size={28}/></div>
      <p className="badge"><span aria-hidden="true"/>{copy.eyebrow}</p>
      <h1>{copy.title}</h1>
      <p>{copy.intro}</p>
    </section>
    <div className="portfolio-groups">
      {categories.map((category) => {
        const products = publishedProducts.filter((product) => product.category === category);
        if (!products.length) return null;
        return <section className="portfolio-group" key={category} aria-labelledby={`portfolio-${category}`}>
          <div className="portfolio-group-heading">
            <div><h2 id={`portfolio-${category}`}>{locale === "tr" ? ({apps:"Mobil uygulamalar",games:"Oyunlar",web:"Web ürünleri"}[category]) : ({apps:"Mobile applications",games:"Games",web:"Web products"}[category])}</h2><p>{copy.groupIntro[category]}</p></div>
            <span>{products.length.toString().padStart(2,"0")}</span>
          </div>
          <ProductGrid products={products} locale={locale} category={category}/>
        </section>;
      })}
    </div>
    <aside className="portfolio-note">
      <div><p className="badge">MZG STUDIO</p><h2>{copy.noteTitle}</h2><p>{copy.note}</p></div>
      <a className="button button-secondary" href={`/${locale}#contact`}>{locale === "tr" ? "Projenizi konuşalım" : "Discuss your project"}<ArrowUpRight size={16} aria-hidden/></a>
    </aside>
  </CatalogShell>;
}
