import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { catalogCopy } from "../lib/catalog-copy";
import { copy } from "../lib/copy";
import { legalMessages, systemMessages } from "./legal";
import { routing } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  return {
    locale,
    timeZone: "UTC",
    messages: { common: copy[locale], catalog: catalogCopy[locale], legal: legalMessages[locale], system: systemMessages[locale] },
  };
});
