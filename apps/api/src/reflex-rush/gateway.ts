import { operations, playerSections, type Operation } from "@mzg/shared/reflex-rush";

export type GatewayEnv = {
  REFLEX_RUSH_ADMIN_ORIGIN?: string;
  REFLEX_RUSH_ADMIN_KEY_ID?: string;
  REFLEX_RUSH_ADMIN_SECRET?: string;
  REFLEX_RUSH_ADMIN_ROLE_BINDINGS?: string;
};

const domains = ["minigames", "ads", "flags", "bots", "ai", "economy"];
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const cosmeticId = /^[a-z0-9_.-]{1,64}$/;
const idempotency = /^[A-Za-z0-9_-]{8,96}$/;
const encode = new TextEncoder();
const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");

export function matchOperation(method: string, path: string) {
  const parts = path.split("/");
  return operations.find(operation => {
    if (operation.method !== method) return false;
    const template = operation.path.split("/");
    return template.length === parts.length && template.every((part, index) => {
      const value = parts[index];
      switch (part) {
        case "{id}":
          return operation.path === "/economy/cosmetics/{id}" ? cosmeticId.test(value) && value !== "." && value !== ".." : uuid.test(value);
        case "{entityId}": return uuid.test(value);
        case "{type}": return ["RUN", "DUEL", "NOTE", "MESSAGE"].includes(value);
        case "{domain}": return domains.includes(value);
        case "{version}": return /^[1-9][0-9]{0,9}$/.test(value);
        case "{section}": return playerSections.some(section => section === value);
        default: return part === value;
      }
    });
  });
}

export function roleFor(env: GatewayEnv, actor: string): string | undefined {
  try {
    const bindings: unknown = JSON.parse(env.REFLEX_RUSH_ADMIN_ROLE_BINDINGS ?? "{}");
    if (!bindings || typeof bindings !== "object" || Array.isArray(bindings) || !Object.hasOwn(bindings, actor)) return;
    const role = (bindings as Record<string, unknown>)[actor];
    if (typeof role === "string" && operations[0].roles.includes(role)) return role;
  } catch {
    return;
  }
}

export function mayCall(operation: Operation, role: string, path: string) {
  if (!operation.roles.includes(role)) return false;
  if (operation.method === "GET" || !path.startsWith("/config/")) return true;
  const domain = path.split("/")[2];
  return role === "SUPER_ADMIN" ||
    (role === "GAME_ADMIN" && ["minigames", "ads", "bots", "ai"].includes(domain)) ||
    (role === "MARKETING_MANAGER" && domain === "ads") ||
    (role === "ECONOMY_MANAGER" && domain === "economy");
}

export async function sign(secret: string, method: string, target: string, body: ArrayBuffer,
  actor: string, role: string, timestamp: string, nonce: string) {
  const digest = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", body)));
  const canonical = ["RRADMIN1", timestamp, nonce, method, target, digest, actor, role].join("\n");
  const key = await crypto.subtle.importKey("raw", encode.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, encode.encode(canonical))));
}

const responseHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const error = (status: number, code: string, requestId?: string) =>
  Response.json({ error: { code, ...(requestId && { requestId }) } }, { status, headers: responseHeaders });
const validCode = (value: unknown): value is string => typeof value === "string" && /^[A-Z][A-Z0-9_]{1,79}$/.test(value);

export async function forwardReflexRush(request: Request, env: GatewayEnv, actor: string, path: string,
  upstream: typeof fetch = fetch, timeoutMs = 15_000) {
  const operation = matchOperation(request.method, path);
  if (!operation) return error(404, "RR_ROUTE_NOT_ALLOWED");
  const role = roleFor(env, actor);
  if (!role || !mayCall(operation, role, path)) return error(403, "RR_PERMISSION_DENIED");

  const secret = env.REFLEX_RUSH_ADMIN_SECRET;
  const keyId = env.REFLEX_RUSH_ADMIN_KEY_ID;
  const origin = env.REFLEX_RUSH_ADMIN_ORIGIN;
  if (!secret || secret.length < 32 || !keyId || !/^[a-z0-9][a-z0-9_-]{2,31}$/.test(keyId) ||
      !origin || !/^https:\/\/[a-z0-9.-]+(?::[0-9]+)?$/i.test(origin) || !/^[A-Za-z0-9@._:-]{3,64}$/.test(actor)) {
    return error(503, "RR_GATEWAY_UNAVAILABLE");
  }

  const isMutation = operation.method !== "GET";
  const mutationKey = request.headers.get("Idempotency-Key");
  if (isMutation && (!mutationKey || !idempotency.test(mutationKey))) return error(400, "IDEMPOTENCY_KEY_REQUIRED");
  if (isMutation && (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json" ||
      request.headers.has("Content-Encoding"))) return error(415, "RR_JSON_REQUIRED");

  // Use the same URL serialization for fetch and the signature. Do not use URLSearchParams here.
  const incoming = new URL(request.url);
  const url = new URL(origin + "/api/v1/admin" + path + incoming.search);
  const target = url.href.slice(url.origin.length);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const body = isMutation ? await request.arrayBuffer() : new ArrayBuffer(0);
    if (body.byteLength > 256_000) return error(413, "RR_BODY_TOO_LARGE");
    const timestamp = String(Math.floor(Date.now() / 1000));
    const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
    const signature = await sign(secret, operation.method, target, body, actor, role, timestamp, nonce);
    const headers = new Headers({
      Accept: "application/json",
      "X-Admin-Key-Id": keyId,
      "X-Admin-Timestamp": timestamp,
      "X-Admin-Nonce": nonce,
      "X-Admin-Actor": actor,
      "X-Admin-Role": role,
      "X-Admin-Signature": signature,
    });
    if (isMutation) {
      headers.set("Content-Type", "application/json");
      headers.set("Idempotency-Key", mutationKey!);
    }
    const result = await upstream(url, {
      method: operation.method, headers, body: isMutation ? body : undefined,
      redirect: "manual", signal: controller.signal,
    });
    if (result.status >= 300 && result.status < 400) return error(502, "RR_UPSTREAM_RESPONSE");
    if (!result.headers.get("Content-Type")?.toLowerCase().includes("application/json")) {
      return error(502, "RR_UPSTREAM_RESPONSE");
    }
    const payload = await result.json() as { error?: { code?: unknown; requestId?: unknown } };
    if (!result.ok) {
      const code = payload?.error?.code;
      const requestId = payload?.error?.requestId;
      const safeRequestId = typeof requestId === "string" && /^[a-f0-9-]{36}$/i.test(requestId) ? requestId : undefined;
      return error(result.status, validCode(code) && !code.includes(secret) ? code : "RR_UPSTREAM_ERROR", safeRequestId);
    }
    // Current OS-43A responses are JSON. Drop credentials and any accidentally reflected auth material.
    const credentials = [secret, signature, request.headers.get("Cf-Access-Jwt-Assertion")];
    const reflectsCredential = (value: string) => credentials.some(credential => credential && value.includes(credential));
    const sanitized = JSON.stringify(payload, (key, value: unknown) => {
      if (reflectsCredential(key) || /^(keyid|adminsecret|secret|password(hash)?|signature|xadminsignature|token|accesstoken|refreshtoken|purchasetoken|receipt)$/i.test(key.replace(/[_-]/g, ""))) return undefined;
      if (typeof value === "string" && reflectsCredential(value)) return "[redacted]";
      return value;
    });
    const outgoing = new Headers(responseHeaders);
    outgoing.set("Content-Type", "application/json; charset=utf-8");
    if (result.headers.get("Idempotent-Replay") === "true") outgoing.set("Idempotent-Replay", "true");
    return new Response(sanitized, { status: result.status, headers: outgoing });
  } catch {
    return controller.signal.aborted ? error(504, "RR_UPSTREAM_TIMEOUT") : error(502, "RR_UPSTREAM_UNAVAILABLE");
  } finally {
    clearTimeout(timeout);
  }
}
