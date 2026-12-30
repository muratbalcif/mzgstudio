import { useTranslations } from "next-intl";
import Image from "next/image";
import type { Locale, Product } from "../../types/product";

export function StoreBadges({ links, locale }: { links: Product["storeLinks"]; locale: Locale }) {
  const t = useTranslations("system");
  const tr = locale === "tr";
  return <>
    {links.appStore && <a className="download-badge app-store-badge" data-event="app_store" href={links.appStore} target="_blank" rel="noopener noreferrer">
      <Image unoptimized src={`/store-badges/app-store-${locale}.svg`} width={tr ? 151 : 120} height={40} alt={t("appStore")} />
    </a>}
    {links.googlePlay && <a className="download-badge google-play-badge" data-event="google_play" href={links.googlePlay} target="_blank" rel="noopener noreferrer">
      <Image unoptimized src={`/store-badges/google-play-${locale}.png`} width={646} height={250} alt={t("googlePlay")} />
    </a>}
  </>;
}
