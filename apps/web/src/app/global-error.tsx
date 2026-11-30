"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { systemMessages } from "../i18n/legal";
import "./globals.css";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  const locale = usePathname()?.split("/")[1] === "tr" ? "tr" : "en";
  const t = systemMessages[locale];
  return <html lang={locale}><body><main className="wrap error-panel">
    <h1>{t.failure}</h1><p>{t.failureText}</p>
    <div className="buttons">
      <button className="button button-primary" type="button" onClick={reset}>{t.retry}</button>
      <Link className="button button-secondary" href={`/${locale}`}>{t.home}</Link>
    </div>
  </main></body></html>;
}
