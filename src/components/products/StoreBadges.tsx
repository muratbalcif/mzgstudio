import Image from "next/image";
import type { Locale, Product } from "../../types/product";

export function StoreBadges({ links, locale }: { links: Product["storeLinks"]; locale: Locale }) {
  const tr = locale === "tr";
  return <>
    {links.appStore && <a className="download-badge app-store-badge" href={links.appStore}>
      <Image unoptimized src={`/store-badges/app-store-${locale}.svg`} width={tr ? 151 : 120} height={40} alt={tr ? "App Store’dan indirin" : "Download on the App Store"} />
    </a>}
    {links.googlePlay && <a className="download-badge google-play-badge" href={links.googlePlay}>
      <Image unoptimized src={`/store-badges/google-play-${locale}.png`} width={646} height={250} alt={tr ? "Google Play’den alın" : "Get it on Google Play"} />
    </a>}
  </>;
}
