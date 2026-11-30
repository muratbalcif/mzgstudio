"use client";

import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

type Choice = "granted" | "denied" | null;
declare global {
  interface Window {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
    [key: `ga-disable-${string}`]: boolean | undefined;
  }
}
const key = "mzg-analytics-consent-v1";
const changeEvent = "mzg-analytics-preference";
let memoryChoice: Choice = null;
const pageViews = new Map<string, string>();

function savedChoice(): Choice {
  try {
    const value = localStorage.getItem(key);
    return value === "granted" || value === "denied" ? value : null;
  } catch { return memoryChoice; }
}

function subscribe(listener: () => void) {
  window.addEventListener(changeEvent, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(changeEvent, listener);
    window.removeEventListener("storage", listener);
  };
}

function setChoice(choice: Exclude<Choice, null>) {
  memoryChoice = choice;
  try { localStorage.setItem(key, choice); } catch { /* Keep the preference for the current page. */ }
  window.dispatchEvent(new Event(changeEvent));
}

export function useAnalyticsChoice() { return useSyncExternalStore(subscribe, savedChoice, () => null); }

export function AnalyticsConsent({ measurementId }: { measurementId?: string }) {
  const t = useTranslations("system");
  const choice = useAnalyticsChoice();
  const pathname = usePathname();

  useEffect(() => {
    if (!measurementId) return;
    const analytics = window;
    analytics[`ga-disable-${measurementId}`] = choice !== "granted";
    if (choice !== "granted") {
      pageViews.delete(measurementId);
      analytics.gtag?.("consent", "update", { analytics_storage: "denied" });
      const domain = location.hostname;
      const domains = domain.endsWith(".mzgstudio.com") ? [domain, "mzgstudio.com"] : [domain];
      for (const cookie of document.cookie.split(";")) {
        const name = cookie.trim().split("=")[0];
        if (name === "_ga" || name === `_ga_${measurementId.slice(2)}`) {
          document.cookie = `${name}=; Max-Age=0; Path=/`;
          for (const host of domains) document.cookie = `${name}=; Max-Age=0; Path=/; Domain=${host}`;
        }
      }
      return;
    }
    if (!document.getElementById("mzg-ga4")) {
      const queue = analytics.dataLayer ??= [];
      analytics.gtag = (...args) => queue.push(args);
      analytics.gtag("consent", "default", {
        analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied",
      });
      analytics.gtag("js", new Date());
      analytics.gtag("config", measurementId, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false });
      const script = document.createElement("script");
      script.id = "mzg-ga4";
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
      document.head.append(script);
    } else {
      analytics.gtag?.("consent", "update", { analytics_storage: "granted" });
    }
    if (pageViews.get(measurementId) !== pathname) {
      pageViews.set(measurementId, pathname);
      analytics.gtag?.("event", "page_view", { page_location: new URL(pathname, location.origin).href });
    }
  }, [choice, measurementId, pathname]);

  return <details className="analytics-settings">
    <summary>{t("settings")}</summary>
    <p>{t("choice")}</p>
    <div>
      <button type="button" className="button button-secondary" onClick={() => setChoice("granted")}>{t("allow")}</button>
      <button type="button" className="button button-secondary" onClick={() => setChoice("denied")}>{t("decline")}</button>
    </div>
    <p role="status">{t(choice === "granted" ? "accepted" : choice === "denied" ? "rejected" : "pending")}</p>
  </details>;
}
