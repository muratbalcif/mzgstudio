"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

export default function LocaleError({ reset }: { error: Error; reset: () => void }) {
  const locale = useLocale();
  const t = useTranslations("system");
  return <main className="wrap error-panel">
    <h1>{t("failure")}</h1>
    <p>{t("failureText")}</p>
    <div className="buttons">
      <button className="button button-primary" type="button" onClick={reset}>{t("retry")}</button>
      <Link className="button button-secondary" href={`/${locale}`}>{t("home")}</Link>
    </div>
  </main>;
}
