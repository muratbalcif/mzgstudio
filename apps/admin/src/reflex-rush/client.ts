import { reflexRushResource, type Operation } from "@mzg/shared/reflex-rush";
import { origin } from "../api";

export type Data = Record<string, unknown>;
export const record = (value: unknown): Data =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Data : {};
export const records = (value: unknown) => Array.isArray(value) ? value.map(record) : [];
export const text = (value: unknown) => typeof value === "string" || typeof value === "number" ? String(value) : "";

export async function call(path: string, options?: { method: Operation["method"]; body: string; key: string }) {
  const response = await fetch(`${origin}/api/v1/admin/${reflexRushResource}${path}`, {
    credentials: "include",
    cache: "no-store",
    ...(options && {
      method: options.method, body: options.body,
      headers: { "Content-Type": "application/json", "X-MZG-Request": "1", "Idempotency-Key": options.key },
    }),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok || payload === null) {
    const problem = record(payload).error;
    const code = text(record(problem).code) || text(problem) || `HTTP_${response.status}`;
    throw new Error([code, text(record(problem).requestId)].filter(Boolean).join(" · "));
  }
  return payload;
}

export function resource(template: string, params: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => encodeURIComponent(params[key] ?? ""));
}
