import { defineRouting } from "next-intl/routing";
import { locales } from "../types/product";

export const routing = defineRouting({ locales, defaultLocale: "en", localePrefix: "always" });
