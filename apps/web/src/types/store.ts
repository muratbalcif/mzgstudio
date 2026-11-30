import type { Category, Localized, ProductScreenshot } from "./product";

export type Store = "googlePlay" | "appStore";

export interface StoreListing {
  id: string;
  name: Localized<string>;
  description: Localized<string>;
  url: string;
  category: Exclude<Category, "web">;
  icon: { src: `/products/${string}`; width: number; height: number };
  screenshots: readonly ProductScreenshot[];
}

export type StoreCache = Record<Store, Record<string, StoreListing>>;
