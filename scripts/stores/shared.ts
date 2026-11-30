import { load } from "cheerio";
import type { StoreListing } from "../../src/types/store";

export interface RemoteListing extends Omit<StoreListing, "icon" | "screenshots"> {
  icon: string;
  screenshots: string[];
}

export async function request(url: string, redirect: RequestRedirect = "follow") {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  return response;
}

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected store metadata object");
  return value as Record<string, unknown>;
}

export function requiredText(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`Missing ${field}`);
  return value.trim();
}

export function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export function schema($: ReturnType<typeof load>, type: string) {
  for (const element of $('script[type="application/ld+json"]').get()) {
    try {
      const value = object(JSON.parse($(element).text()));
      if (value["@type"] === type) return value;
    } catch { /* Ignore unrelated or malformed structured data blocks. */ }
  }
  throw new Error(`Missing ${type} structured data`);
}
