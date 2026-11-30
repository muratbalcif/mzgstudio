import { z } from "zod";
import { categories, legalKinds, productStatuses, roles } from "@mzg/shared";

export const uuid = z.uuid();
export const slug = z.string().min(1).max(100).regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/);
export const https = z.url({ protocol: /^https$/ }).max(2048);
const optionalUrl = z.union([https, z.literal("")]).optional();
export const localized = <T extends z.ZodType>(value: T) => z.object({ tr: value, en: value });
const line = z.string().trim().min(1).max(200);
const copy = z.string().trim().max(20_000);
const seo = z.object({ title: localized(copy).optional(), description: localized(copy).optional(), canonical: optionalUrl, image: optionalUrl, noindex: z.boolean().default(false), structuredData: z.record(z.string(), z.unknown()).optional() });
export const product = z.object({
  slug, name: line, category: z.enum(categories), status: z.enum(productStatuses), featured: z.boolean(),
  displayOrder: z.int().min(0).max(1_000_000),
  description: localized(z.string().trim().min(1).max(1000)),
  longDescription: localized(copy).optional(), features: localized(z.array(line).max(40)),
  platforms: z.array(z.enum(["android","ios","web"])).max(3),
  icon: z.enum(["baby","moon","route","gem","grid","zap","school","calendar"]).default("route"),
  theme: z.enum(["rose","mint","blue","amber","violet"]).default("violet"),
  website: optionalUrl, video: optionalUrl, github: optionalUrl,
  storeLinks: z.object({ googlePlay: z.url({ protocol: /^https$/, hostname: /^play\.google\.com$/ }).optional(), appStore: z.url({ protocol: /^https$/, hostname: /^apps\.apple\.com$/ }).optional() }),
  support: z.string().regex(/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/).optional(),
  version: z.string().max(80).optional(), releaseDate: z.iso.date().optional(),
  tags: z.array(line).max(30).optional(), related: z.array(slug).max(20).optional(),
  iconAsset: uuid.optional(), coverAsset: uuid.optional(), screenshotAssets: z.array(uuid).max(12).default([]),
  seo: seo.optional(),
});
export type ProductInput = z.infer<typeof product>;
export const contact = z.object({ name: line, email: z.email().max(254), subject: line, message: z.string().trim().min(10).max(5000), product: slug.optional(), turnstile: z.string().min(1).max(2048), website: z.literal("").optional() });
export const messageUpdate = z.object({ status: z.enum(["NEW","IN_PROGRESS","RESOLVED","ARCHIVED"]), note: z.string().max(3000).optional() });
export const legal = z.object({ productId: uuid, kind: z.enum(legalKinds), body: localized(z.string().min(1).max(20000)), effective: z.iso.date().optional(), publish: z.boolean(), review: localized(z.string().max(3000)).optional() });
export const user = z.object({ email: z.email().max(254).transform((v) => v.toLowerCase()), role: z.enum(roles), active: z.boolean() });
export const network = z.object({ name: line, domain: z.hostname(), enabled: z.boolean() });
export const seller = z.object({ networkId: uuid, domain: z.hostname().transform((v) => v.toLowerCase()), publisherId: z.string().min(1).max(120).regex(/^[0-9a-z_.-]+$/i), relationship: z.enum(["DIRECT","RESELLER"]), certification: z.string().regex(/^[a-z0-9]{1,64}$/i).optional(), enabled: z.boolean(), verified: z.boolean() });
export const settings = z.object({ studioName: line, contactEmail: z.email(), logo: optionalUrl, favicon: optionalUrl, hero: localized(copy).optional(), intro: localized(copy).optional(), about: localized(copy).optional(), footer: localized(copy).optional(), services: localized(z.array(z.object({ title: line, description: copy })).max(30)).optional(), developerLinks: z.object({ google: optionalUrl, apple: optionalUrl }).optional(), defaultLocale: z.enum(["en","tr"]).default("en"), theme: z.enum(["dark","light"]).default("dark"), searchConsole: z.string().max(200).optional(), analyticsEnabled: z.boolean().default(false), seo: seo.optional() });
export const event = z.object({ type: z.enum(["page_view","product_view","google_play","app_store","website"]), path: z.string().max(250).regex(/^\/(?:en|tr)(?:\/[a-z0-9./-]+)?$/), product: slug.optional(), source: z.enum(["direct","search","social","referral"]).optional(), platform: z.enum(["mobile","desktop","unknown"]).optional(), id: uuid });
