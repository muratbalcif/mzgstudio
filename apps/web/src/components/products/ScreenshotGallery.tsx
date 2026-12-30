import { useTranslations } from "next-intl";
import Image from "next/image";
import type { Locale, ProductScreenshot } from "../../types/product";

export function ScreenshotGallery({ screenshots, locale }: { screenshots: readonly ProductScreenshot[]; locale: Locale }) {
  const t = useTranslations("catalog");
  if (!screenshots.length) return null;
  return <section id="screenshots" className="detail-section screenshot-section" aria-labelledby="screenshots-title">
    <div className="screenshot-heading">
      <div>
        <p className="detail-kicker">{t("productOverview")}</p>
        <h2 id="screenshots-title">{t("gallery")}</h2>
      </div>
      <span className="screenshot-count">{t("screenshotCount", { count: screenshots.length })}</span>
    </div>
    <ul className="screenshot-gallery">
      {screenshots.map((shot, index) => {
        const number = String(index + 1).padStart(2, "0");
        return <li key={shot.src}>
          <a href={shot.src} target="_blank" rel="noreferrer" aria-label={t("openScreenshot", { number })}>
            <span className="screenshot-image">
              <Image src={shot.src} alt={shot.alt[locale]} width={shot.width} height={shot.height} sizes="(max-width: 480px) 72vw, (max-width: 900px) 42vw, 280px" />
            </span>
            <span className="screenshot-caption">
              <span>{t("screenshotLabel", { number })}</span>
              <span aria-hidden="true">↗</span>
            </span>
          </a>
        </li>;
      })}
    </ul>
  </section>;
}
