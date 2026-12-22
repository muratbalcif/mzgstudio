import { describe, expect, it } from "vitest";
import { changes } from "../src/publication";

const base = { products: [{ id: "a", name: "Alpha" }, { id: "b", name: "Beta" }], legal: { a: { privacy: { version: "1" } } },
  legalProductNames: { a: "Alpha" }, settings: { x: 1 }, appAds: "", media: [] };

describe("publication changes", () => {
  it("lists added, removed and updated content", () => {
    const next = { ...base, products: [{ id: "a", name: "Alpha 2" }, { id: "c", name: "Gamma" }],
      legal: { a: { privacy: { version: "2" } } }, appAds: "x.com, 1, DIRECT\n" };
    expect(changes(next, base)).toEqual([
      { kind: "product", action: "updated", name: "Alpha 2" }, { kind: "product", action: "added", name: "Gamma" },
      { kind: "product", action: "removed", name: "Beta" }, { kind: "legal", action: "updated", name: "Alpha · privacy" },
      { kind: "appAds", action: "updated", name: "app-ads.txt" },
    ]);
  });
  it("is empty when nothing differs", () => expect(changes(base, base)).toEqual([]));
});
