import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

export default function LocaleNotFound() {
  const locale = useLocale();
  const t = useTranslations("system");
  return <main className="wrap error-panel">
    <h1>{t("missing")}</h1>
    <p>{t("missingText")}</p>
    <Link className="button button-primary" href={`/${locale}`}>{t("home")}</Link>
  </main>;
}
