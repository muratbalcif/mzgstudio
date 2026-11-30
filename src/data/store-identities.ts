import type { Store } from "../types/store";

export const storeIdentities: Record<string, Partial<Record<Store, string>>> = {
  yonababy: { googlePlay: "com.yonababy.app" },
  "namaz-vakti": { googlePlay: "com.murat.iftarvakti", appStore: "6827946788" },
  rotawide: { googlePlay: "com.rotawide.app" },
  "jungle-gem": { googlePlay: "com.mzgstudio.blockpuzzle" },
  "modern-2048": { googlePlay: "com.modern2048.game" },
};

export function importedSlug(store: Store, id: string) {
  return Object.entries(storeIdentities).find(([, ids]) => ids[store] === id)?.[0] ??
    (store === "googlePlay" ? `android-${id.toLowerCase()}` : `ios-${id}`);
}
