import { websiteSettings } from "../data/publication";
import Link from "next/link";
import { AnalyticsConsent } from "./analytics-consent";
import { useTranslations } from "next-intl";
import { ArrowUpRight } from "lucide-react";
import { developerLinks, type Locale } from "../lib/site";
import { Brand } from "./design";

export function SiteFooter({ locale }: { locale: Locale }) {
  const t = useTranslations("common");
  const legal = useTranslations("legal");
  const measurementId = process.env.NEXT_PUBLIC_GA4_ID;
  return <footer className="footer">
    <div className="wrap">
      <div className="footer-inner">
        <Brand />
        <nav className="store-links" aria-label={t("stores")}>
          <Link href={`/${locale}/legal`}>{legal("title")}</Link>
          <a href={developerLinks.google}>Google Play <ArrowUpRight size={15} aria-hidden /></a>
          <a href={developerLinks.apple}>App Store <ArrowUpRight size={15} aria-hidden /></a>
        </nav>
      </div>
      {(websiteSettings?.analyticsEnabled || (measurementId && /^G-[A-Z0-9]+$/.test(measurementId))) && <AnalyticsConsent measurementId={measurementId && /^G-[A-Z0-9]+$/.test(measurementId) ? measurementId : undefined} />}
      {!!websiteSettings?.social?.length && <ul className="store-links">{websiteSettings.social.map(({label,url})=><li key={url}><a href={url}>{label}</a></li>)}</ul>}
      <p className="footer-meta">{websiteSettings?.footer?.[locale] ?? `© 2026 MZG Studio. ${t("rights")}`}</p>
    </div>
  </footer>;
}
