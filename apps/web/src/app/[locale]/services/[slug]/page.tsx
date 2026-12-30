import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ArrowUpRight, CheckCircle2, Code2, Layers3, Smartphone, Workflow } from "lucide-react";
import { SiteHeader } from "../../../../components/site-header";
import { SiteFooter } from "../../../../components/site-footer";
import { Badge, ButtonLink, Card, SectionHeader } from "../../../../components/design";
import { isLocale, locales, siteUrl, type Locale } from "../../../../lib/site";

const serviceSlugs = ["android-development", "mobile-modernization", "backend-integration", "technical-consulting"] as const;
type ServiceSlug = typeof serviceSlugs[number];

const content: Record<Locale, Record<ServiceSlug, {
  eyebrow: string; title: string; intro: string; outcome: string;
  deliverables: string[]; fit: string[]; steps: { title: string; body: string }[];
}>> = {
  en: {
    "android-development": {
      eyebrow: "MOBILE APPLICATION DEVELOPMENT", title: "Android applications built to last.",
      intro: "Build a native Android product with a clear architecture, thoughtful user experience and engineering practices that support long-term growth.",
      outcome: "From the first technical decisions to release readiness, get experienced Android engineering focused on quality and maintainability.",
      deliverables: ["Kotlin and Jetpack Compose development", "App architecture and modularization", "API, authentication and platform integrations", "Performance, accessibility and release preparation"],
      fit: ["A new Android product needs a reliable technical foundation.", "An existing team needs senior Android delivery capacity.", "A product needs a focused feature or platform integration."],
      steps: [{title:"Understand the product",body:"Align on user needs, constraints, existing systems and the definition of done."},{title:"Shape the solution",body:"Agree on architecture, implementation scope, milestones and technical risks."},{title:"Build and validate",body:"Deliver in focused increments with code quality, testing and practical handover in mind."}]
    },
    "mobile-modernization": {
      eyebrow: "MOBILE MODERNIZATION", title: "Make your existing mobile app ready for what’s next.",
      intro: "Improve the stability, performance and maintainability of an existing mobile application without losing sight of users or business continuity.",
      outcome: "A pragmatic modernization path that prioritizes the highest-impact issues and reduces unnecessary rewrite risk.",
      deliverables: ["Architecture and codebase assessment", "Performance and startup-time optimization", "Dependency, SDK and platform upgrades", "Stability improvements and technical-debt roadmap"],
      fit: ["Release cycles are slowing down or becoming risky.", "The codebase is difficult to maintain or extend.", "Performance, crashes or platform compatibility need attention."],
      steps: [{title:"Assess the current state",body:"Review architecture, dependencies, app behavior, delivery workflow and known pain points."},{title:"Prioritize improvements",body:"Separate urgent stability work from structural changes and define measurable milestones."},{title:"Modernize incrementally",body:"Implement improvements in controlled steps while protecting existing product behavior."}]
    },
    "backend-integration": {
      eyebrow: "BACKEND & API INTEGRATION", title: "Connect mobile experiences to dependable services.",
      intro: "Design and implement the integration layer between mobile applications, backend services and third-party platforms.",
      outcome: "Clear API contracts, resilient data flows and integrations that are easier to test, monitor and evolve.",
      deliverables: ["REST API integration and client architecture", "Authentication and secure session flows", "Error handling, retry and offline-aware behavior", "Third-party SDK and service integration"],
      fit: ["A mobile product is connecting to a new backend.", "Existing API integrations are fragile or inconsistent.", "A third-party service must be introduced safely."],
      steps: [{title:"Map the data flows",body:"Identify systems, endpoints, authentication requirements and failure scenarios."},{title:"Define integration contracts",body:"Establish models, error semantics, security boundaries and client responsibilities."},{title:"Implement and verify",body:"Build the integration with testable boundaries and validate real-world edge cases."}]
    },
    "technical-consulting": {
      eyebrow: "TECHNICAL CONSULTING", title: "Make better engineering decisions with senior support.",
      intro: "Bring an experienced engineering perspective to architecture, delivery challenges and the technical decisions shaping your product.",
      outcome: "Actionable recommendations grounded in your team's context, delivery constraints and product priorities.",
      deliverables: ["Architecture and technical direction reviews", "Codebase and delivery-process assessments", "Technical roadmap and risk prioritization", "Pairing, mentoring and hands-on problem solving"],
      fit: ["Your team needs a second opinion on a critical decision.", "A technical challenge is blocking delivery.", "You need a practical plan before investing in a larger change."],
      steps: [{title:"Frame the challenge",body:"Clarify goals, context, constraints and the decisions that need to be made."},{title:"Review the evidence",body:"Inspect the relevant architecture, code, workflows or technical options."},{title:"Leave with a plan",body:"Receive prioritized next steps, trade-offs and a clear implementation direction."}]
    }
  },
  tr: {
    "android-development": {
      eyebrow: "MOBİL UYGULAMA GELİŞTİRME", title: "Uzun ömürlü Android uygulamaları.",
      intro: "Net bir mimari, özenli kullanıcı deneyimi ve uzun vadeli gelişimi destekleyen mühendislik pratikleriyle native Android ürününüzü geliştirin.",
      outcome: "İlk teknik kararlardan yayın hazırlığına kadar kalite ve sürdürülebilirlik odağında deneyimli Android mühendisliği.",
      deliverables: ["Kotlin ve Jetpack Compose geliştirme", "Uygulama mimarisi ve modülerleştirme", "API, kimlik doğrulama ve platform entegrasyonları", "Performans, erişilebilirlik ve yayın hazırlığı"],
      fit: ["Yeni Android ürününüz için güvenilir bir teknik temel gerekiyor.", "Ekibinizin kıdemli Android geliştirme kapasitesine ihtiyacı var.", "Ürününüz için belirli bir özellik veya platform entegrasyonu geliştirilecek."],
      steps: [{title:"Ürünü anlayalım",body:"Kullanıcı ihtiyaçlarını, kısıtları, mevcut sistemleri ve başarı ölçütlerini netleştirelim."},{title:"Çözümü şekillendirelim",body:"Mimariyi, kapsamı, kilometre taşlarını ve teknik riskleri birlikte belirleyelim."},{title:"Geliştirelim ve doğrulayalım",body:"Kod kalitesi, test ve uygulanabilir devir sürecini gözeterek aşamalı teslimat yapalım."}]
    },
    "mobile-modernization": {
      eyebrow: "MOBİL UYGULAMA MODERNİZASYONU", title: "Mevcut mobil uygulamanızı geleceğe hazırlayın.",
      intro: "Kullanıcıları ve iş sürekliliğini göz ardı etmeden mevcut mobil uygulamanızın kararlılığını, performansını ve sürdürülebilirliğini iyileştirin.",
      outcome: "En yüksek etkiyi yaratacak sorunlara öncelik veren, gereksiz yeniden yazım riskini azaltan uygulanabilir bir modernizasyon planı.",
      deliverables: ["Mimari ve kod tabanı değerlendirmesi", "Performans ve açılış süresi optimizasyonu", "Bağımlılık, SDK ve platform güncellemeleri", "Kararlılık iyileştirmeleri ve teknik borç yol haritası"],
      fit: ["Yayın süreçleri yavaşlıyor veya riskli hale geliyor.", "Kod tabanının bakımı ve genişletilmesi zorlaşıyor.", "Performans, çökme veya platform uyumluluğu sorunları yaşanıyor."],
      steps: [{title:"Mevcut durumu değerlendirelim",body:"Mimariyi, bağımlılıkları, uygulama davranışını, teslimat akışını ve bilinen sorunları inceleyelim."},{title:"İyileştirmeleri önceliklendirelim",body:"Acil kararlılık çalışmalarını yapısal değişikliklerden ayıralım ve ölçülebilir hedefler belirleyelim."},{title:"Aşamalı modernize edelim",body:"Mevcut ürün davranışını koruyarak iyileştirmeleri kontrollü adımlarla hayata geçirelim."}]
    },
    "backend-integration": {
      eyebrow: "BACKEND VE API ENTEGRASYONU", title: "Mobil deneyimleri güvenilir servislere bağlayın.",
      intro: "Mobil uygulamalar, backend servisleri ve üçüncü taraf platformlar arasındaki entegrasyon katmanını tasarlayın ve hayata geçirin.",
      outcome: "Test edilmesi, izlenmesi ve geliştirilmesi daha kolay API sözleşmeleri, dayanıklı veri akışları ve entegrasyonlar.",
      deliverables: ["REST API entegrasyonu ve istemci mimarisi", "Kimlik doğrulama ve güvenli oturum akışları", "Hata yönetimi, yeniden deneme ve çevrimdışı senaryolar", "Üçüncü taraf SDK ve servis entegrasyonları"],
      fit: ["Mobil ürününüz yeni bir backend sistemine bağlanacak.", "Mevcut API entegrasyonları kırılgan veya tutarsız.", "Üçüncü taraf bir servis güvenli şekilde sisteme dahil edilecek."],
      steps: [{title:"Veri akışlarını çıkaralım",body:"Sistemleri, endpoint'leri, kimlik doğrulama gereksinimlerini ve hata senaryolarını belirleyelim."},{title:"Entegrasyon sözleşmesini tanımlayalım",body:"Modelleri, hata anlamlarını, güvenlik sınırlarını ve istemci sorumluluklarını netleştirelim."},{title:"Geliştirelim ve doğrulayalım",body:"Test edilebilir sınırlarla entegrasyonu geliştirelim, gerçek kullanım senaryolarını doğrulayalım."}]
    },
    "technical-consulting": {
      eyebrow: "TEKNİK DANIŞMANLIK", title: "Kıdemli mühendislik desteğiyle doğru kararlar alın.",
      intro: "Ürününüzü şekillendiren mimari, teslimat zorlukları ve teknik kararlar için deneyimli bir mühendislik bakış açısı kazanın.",
      outcome: "Ekibinizin bağlamına, teslimat kısıtlarına ve ürün önceliklerine dayanan uygulanabilir öneriler.",
      deliverables: ["Mimari ve teknik yön değerlendirmesi", "Kod tabanı ve teslimat süreci incelemesi", "Teknik yol haritası ve risk önceliklendirmesi", "Eşli çalışma, mentorluk ve uygulamalı problem çözme"],
      fit: ["Ekibiniz kritik bir teknik karar için ikinci bir görüşe ihtiyaç duyuyor.", "Teknik bir sorun teslimatı engelliyor.", "Büyük bir değişime yatırım yapmadan önce uygulanabilir bir plan gerekiyor."],
      steps: [{title:"İhtiyacı netleştirelim",body:"Hedefleri, bağlamı, kısıtları ve alınması gereken kararları belirleyelim."},{title:"Mevcut veriyi inceleyelim",body:"İlgili mimariyi, kodu, iş akışlarını veya teknik seçenekleri değerlendirelim."},{title:"Yol haritasıyla ilerleyelim",body:"Önceliklendirilmiş adımlar, ödünleşimler ve net bir uygulama yönü sunalım."}]
    }
  }
};

const serviceNames: Record<Locale, Record<ServiceSlug, string>> = {
  en: { "android-development":"Android development", "mobile-modernization":"Mobile modernization", "backend-integration":"Backend & API integration", "technical-consulting":"Technical consulting" },
  tr: { "android-development":"Android uygulama geliştirme", "mobile-modernization":"Mobil uygulama modernizasyonu", "backend-integration":"Backend ve API entegrasyonu", "technical-consulting":"Teknik danışmanlık" }
};

const icons = { "android-development": Smartphone, "mobile-modernization": Layers3, "backend-integration": Workflow, "technical-consulting": Code2 };
const titles: Record<Locale, { services: string; deliverables: string; fit: string; process: string; contact: string; back: string }> = {
  en: {services:"Services",deliverables:"What we can deliver",fit:"When this service makes sense",process:"A clear, practical process",contact:"Let's talk about your project",back:"All services"},
  tr: {services:"Hizmetler",deliverables:"Neler sunabiliriz?",fit:"Bu hizmet ne zaman doğru tercih?",process:"Net ve uygulanabilir bir süreç",contact:"Projenizi birlikte değerlendirelim",back:"Tüm hizmetler"}
};

export function generateStaticParams() {
  return locales.flatMap((locale) => serviceSlugs.map((slug) => ({ locale, slug })));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: PageProps<"/[locale]/services/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale) || !serviceSlugs.includes(slug as ServiceSlug)) return {};
  const service = content[locale][slug as ServiceSlug];
  const canonical = `/${locale}/services/${slug}`;
  return {
    title: `${service.title} | MZG Studio`,
    description: service.intro,
    alternates: { canonical, languages: { en: `/en/services/${slug}`, tr: `/tr/services/${slug}`, "x-default": `/en/services/${slug}` } },
    openGraph: { title: `${service.title} | MZG Studio`, description: service.intro, url: new URL(canonical, siteUrl).href, type: "website" }
  };
}

export default async function ServicePage({ params }: PageProps<"/[locale]/services/[slug]">) {
  const { locale, slug } = await params;
  if (!isLocale(locale) || !serviceSlugs.includes(slug as ServiceSlug)) notFound();
  const key = slug as ServiceSlug;
  const service = content[locale][key];
  const labels = titles[locale];
  const Icon = icons[key];
  return <>
    <a href="#main" className="skip">{locale === "tr" ? "İçeriğe geç" : "Skip to content"}</a>
    <SiteHeader locale={locale} localePath={`/services/${slug}`} />
    <main id="main" className="service-page" tabIndex={-1}>
      <div className="wrap service-wrap">
        <Link className="service-back" href={`/${locale}`}><ArrowLeft size={16} aria-hidden />{labels.back}</Link>
        <section className="service-hero">
          <div className="service-hero-copy">
            <Badge>{service.eyebrow}</Badge>
            <h1>{service.title}</h1>
            <p className="service-lead">{service.intro}</p>
            <p className="service-outcome">{service.outcome}</p>
            <ButtonLink href={`/${locale}#contact`}>{labels.contact}<ArrowUpRight size={17} aria-hidden /></ButtonLink>
          </div>
          <div className="service-symbol" aria-hidden="true"><Icon size={72} strokeWidth={1.25}/><span>MZG / ENGINEERING</span></div>
        </section>
        <section className="service-section">
          <SectionHeader label={locale === "tr" ? "KAPSAM" : "SCOPE"} title={labels.deliverables}/>
          <div className="service-deliverables">{service.deliverables.map(item=><Card key={item} className="service-deliverable"><CheckCircle2 size={19} aria-hidden/><p>{item}</p></Card>)}</div>
        </section>
        <section className="service-section service-fit">
          <SectionHeader label={locale === "tr" ? "DOĞRU İHTİYAÇ" : "GOOD FIT"} title={labels.fit}/>
          <ul>{service.fit.map(item=><li key={item}><span aria-hidden="true">↗</span>{item}</li>)}</ul>
        </section>
        <section className="service-section">
          <SectionHeader label={locale === "tr" ? "ÇALIŞMA MODELİ" : "HOW WE WORK"} title={labels.process}/>
          <div className="service-steps">{service.steps.map((step,index)=><Card key={step.title} className="service-step"><span className="service-step-number">0{index+1}</span><h3>{step.title}</h3><p>{step.body}</p></Card>)}</div>
        </section>
        <section className="service-cta">
          <div><Badge>MZG STUDIO</Badge><h2>{labels.contact}</h2><p>{locale === "tr" ? "Hedefinizi ve mevcut teknik bağlamı paylaşın. Birlikte en doğru başlangıç noktasını belirleyelim." : "Share your goal and current technical context. We’ll identify the most useful next step together."}</p></div>
          <ButtonLink href={`/${locale}#contact`}>{locale === "tr" ? "İletişime geç" : "Get in touch"}<ArrowRight size={17} aria-hidden/></ButtonLink>
        </section>
        <nav className="service-related" aria-label={labels.services}>
          {serviceSlugs.filter(item=>item!==key).map(item=><Link key={item} href={`/${locale}/services/${item}`}>{serviceNames[locale][item]}<ArrowUpRight size={15} aria-hidden/></Link>)}
        </nav>
      </div>
    </main>
    <SiteFooter locale={locale}/>
  </>;
}
