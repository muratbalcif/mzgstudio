import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { catalogCopy } from "../lib/catalog-copy";
import { copy } from "../lib/copy";
import { legalMessages, systemMessages } from "./legal";
import { formMessages } from "./form";
import { websiteSettings } from "../data/publication";
import { routing } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const common = { ...copy[locale] };
  if (websiteSettings?.intro) common.intro=websiteSettings.intro[locale];
  if (websiteSettings?.about) common.aboutText=websiteSettings.about[locale];
  return {
    locale,
    timeZone: "UTC",
    messages: { common, form: formMessages[locale], catalog: catalogCopy[locale], legal: legalMessages[locale], system: systemMessages[locale] },
  };
});
