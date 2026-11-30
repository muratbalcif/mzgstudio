import { useTranslations } from "next-intl";
import Image from "next/image";
import type { Locale, ProductScreenshot } from "../../types/product";

export function ScreenshotGallery({ screenshots, locale }: { screenshots: readonly ProductScreenshot[]; locale: Locale }) {
  const t = useTranslations("catalog");
  if (!screenshots.length) return null;
  return <section className="detail-section" aria-labelledby="screenshots-title">
    <h2 id="screenshots-title">{t("gallery")}</h2>
    <ul className="screenshot-gallery">
      {screenshots.map((shot) => <li key={shot.src}>
        <a href={shot.src}><Image src={shot.src} alt={shot.alt[locale]} width={shot.width} height={shot.height} sizes="(max-width: 480px) 72vw, 280px" /></a>
      </li>)}
    </ul>
  </section>;
}
