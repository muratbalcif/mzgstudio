import type { Store, StoreListing } from "./store";

export const locales = ["en", "tr"] as const;
export type Locale = (typeof locales)[number];

export const categories = ["apps", "games", "web"] as const;
export type Category = (typeof categories)[number];
export type Localized<T> = Record<Locale, T>;
export type Platform = "android" | "ios" | "web";
export type ProductIcon = "baby" | "moon" | "route" | "gem" | "grid" | "zap" | "school" | "calendar";

export interface ProductScreenshot {
  src: `/products/${string}`;
  alt: Localized<string>;
  width: number;
  height: number;
}

export interface Product {
  slug: string;
  name: string;
  category: Category;
  description: Localized<string>;
  features: Localized<readonly string[]>;
  icon: ProductIcon;
  screenshots: readonly ProductScreenshot[];
  platforms: readonly Platform[];
  status: "published" | "draft";
  storeLinks: Partial<Record<Store, string>>;
  storeListings?: Partial<Record<Store, StoreListing>>;
  website?: string;
  video?: string;
  github?: string;
  customIcon?: ProductScreenshot;
  cover?: ProductScreenshot;
  related?: readonly string[];
  longDescription?: Localized<string>;
  seo?: {title?:Localized<string>;description?:Localized<string>;canonical?:string;image?:string;noindex?:boolean;structuredData?:Record<string,unknown>};
  support?: string;
  featured: boolean;
  order: number;
  theme: "rose" | "mint" | "blue" | "amber" | "violet";
}

export type ProductPreview = Pick<Product, "slug" | "name" | "category" | "description" | "features" | "icon" | "platforms" | "featured" | "theme" | "customIcon"> & {
  storeListings?: Partial<Record<Store, Pick<StoreListing, "name" | "icon">>>;
};
