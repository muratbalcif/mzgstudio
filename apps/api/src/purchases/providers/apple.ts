import type { ProductType, ProviderVerifyResult, StoreVerificationProvider } from "../types";

/** SHA-256 of "Apple Root CA - G3" (same value as the macOS system root keychain). */
export const APPLE_ROOT_G3_SHA256 = "63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179";
// Apple marker extensions: WWDR intermediate (1.2.840.113635.100.6.2.1) and App Store signing leaf (…100.6.11.1).
const INTERMEDIATE_OID = hex("060a2a864886f76364060201");
const LEAF_OID = hex("060a2a864886f76364060b01");
const P256 = hex("06082a8648ce3d030107");
const P384 = hex("06052b81040022");
const SHA256_ALG = hex("06082a8648ce3d040302");
const SHA384_ALG = hex("06082a8648ce3d040303");

type Bytes = Uint8Array<ArrayBuffer>;
type Der = { tag: number; start: number; body: number; end: number };

/**
 * Verifies a StoreKit 2 signed transaction (JWS) offline: x5c chain to the pinned Apple Root CA G3,
 * then the JWS signature, bundle and product. Needs no App Store Server API key.
 * The client finishes the StoreKit transaction after the grant, so acknowledge/consume are no-ops here.
 * shortcut: certificate validity dates and OCSP revocation are not checked; add them if Apple revokes a signing key.
 */
export class AppleVerificationProvider implements StoreVerificationProvider {
  platform = "ios" as const;

  constructor(private readonly rootSha256: string = APPLE_ROOT_G3_SHA256) {}

  async verify(input: {
    packageName: string;
    productId: string;
    productType: ProductType;
    purchaseToken: string;
  }): Promise<ProviderVerifyResult> {
    let payload: Record<string, unknown>;
    try {
      payload = await this.verifiedPayload(input.purchaseToken);
    } catch (error) {
      return { ok: false, code: "APPLE_SIGNATURE_INVALID", message: error instanceof Error ? error.message : "Invalid signed transaction." };
    }
    if (payload.bundleId !== input.packageName) {
      return { ok: false, code: "PACKAGE_MISMATCH", message: "Signed transaction belongs to another app." };
    }
    if (payload.productId !== input.productId) {
      return { ok: false, code: "PRODUCT_MISMATCH", message: "Signed transaction is for another product." };
    }
    if (payload.revocationDate) {
      return { ok: false, code: "PURCHASE_REVOKED", message: "Transaction was refunded or revoked." };
    }
    const transactionId = String(payload.transactionId ?? "");
    if (!transactionId) {
      return { ok: false, code: "APPLE_SIGNATURE_INVALID", message: "Signed transaction has no transactionId." };
    }
    return {
      ok: true,
      externalTransactionId: transactionId,
      orderId: String(payload.originalTransactionId ?? transactionId),
      quantity: Number(payload.quantity ?? 1) || 1,
      purchaseState: 0,
      pending: false,
      acknowledged: false,
      raw: { environment: payload.environment, type: payload.type, purchaseDate: payload.purchaseDate },
    };
  }

  async acknowledge(): Promise<{ ok: boolean; code?: string }> {
    return { ok: true };
  }

  async consume(): Promise<{ ok: boolean; code?: string }> {
    return { ok: true };
  }

  private async verifiedPayload(jws: string): Promise<Record<string, unknown>> {
    const parts = jws.split(".");
    if (parts.length !== 3) throw new Error("Malformed JWS.");
    const header = JSON.parse(text(b64url(parts[0]))) as { alg?: string; x5c?: string[] };
    if (header.alg !== "ES256" || !Array.isArray(header.x5c) || header.x5c.length !== 3) throw new Error("Unexpected JWS header.");
    const [leaf, intermediate, root] = header.x5c.map((cert) => Uint8Array.from(atob(cert), (c) => c.charCodeAt(0)));
    if (toHex(await crypto.subtle.digest("SHA-256", root)) !== this.rootSha256) throw new Error("Untrusted root certificate.");
    if (!contains(tbs(intermediate), INTERMEDIATE_OID)) throw new Error("Intermediate is not Apple WWDR.");
    if (!contains(tbs(leaf), LEAF_OID)) throw new Error("Leaf is not an App Store signing certificate.");
    await verifyCert(intermediate, root);
    await verifyCert(leaf, intermediate);
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, await publicKey(leaf), b64url(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!ok) throw new Error("JWS signature mismatch.");
    return JSON.parse(text(b64url(parts[1]))) as Record<string, unknown>;
  }
}

function read(bytes: Bytes, at: number): Der {
  const tag = bytes[at];
  let length = bytes[at + 1];
  let body = at + 2;
  if (length & 0x80) {
    const count = length & 0x7f;
    length = 0;
    for (let i = 0; i < count; i++) length = length * 256 + bytes[body + i];
    body += count;
  }
  if (body + length > bytes.length) throw new Error("Truncated DER.");
  return { tag, start: at, body, end: body + length };
}

function children(bytes: Bytes, node: Der): Der[] {
  const out: Der[] = [];
  for (let at = node.body; at < node.end;) {
    const child = read(bytes, at);
    out.push(child);
    at = child.end;
  }
  return out;
}

function tbs(cert: Bytes): Bytes {
  const [node] = children(cert, read(cert, 0));
  return cert.subarray(node.start, node.end);
}

function spki(cert: Bytes): Bytes {
  const [tbsNode] = children(cert, read(cert, 0));
  const fields = children(cert, tbsNode);
  const node = fields[(fields[0].tag === 0xa0 ? 1 : 0) + 5]; // serial, sigAlg, issuer, validity, subject, SPKI
  return cert.subarray(node.start, node.end);
}

async function publicKey(cert: Bytes): Promise<CryptoKey> {
  const der = spki(cert);
  const namedCurve = contains(der, P384) ? "P-384" : contains(der, P256) ? "P-256" : "";
  if (!namedCurve) throw new Error("Unsupported certificate key.");
  return crypto.subtle.importKey("spki", der, { name: "ECDSA", namedCurve }, false, ["verify"]);
}

async function verifyCert(cert: Bytes, issuer: Bytes): Promise<void> {
  const [, algorithm, signature] = children(cert, read(cert, 0));
  const alg = cert.subarray(algorithm.start, algorithm.end);
  const hash = contains(alg, SHA384_ALG) ? "SHA-384" : contains(alg, SHA256_ALG) ? "SHA-256" : "";
  if (!hash) throw new Error("Unsupported certificate signature.");
  const key = await publicKey(issuer);
  const size = (key.algorithm as EcKeyAlgorithm).namedCurve === "P-384" ? 48 : 32;
  const raw = derSignatureToRaw(cert.subarray(signature.body + 1, signature.end), size); // skip BIT STRING pad byte
  if (!(await crypto.subtle.verify({ name: "ECDSA", hash }, key, raw, tbs(cert)))) throw new Error("Certificate chain is broken.");
}

function derSignatureToRaw(sig: Bytes, size: number): Bytes {
  const out = new Uint8Array(size * 2);
  children(sig, read(sig, 0)).forEach((node, i) => {
    const part = sig.subarray(Math.max(node.body, node.end - size), node.end);
    out.set(part, i * size + size - part.length);
  });
  return out;
}

function contains(haystack: Bytes, needle: Bytes): boolean {
  outer: for (let i = 0; i + needle.length <= haystack.length; i++) {
    for (let j = 0; j < needle.length; j++) if (haystack[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

function b64url(value: string): Bytes {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

function text(bytes: Bytes): string {
  return new TextDecoder().decode(bytes);
}

function hex(value: string): Bytes {
  return Uint8Array.from(value.match(/../g) ?? [], (b) => parseInt(b, 16));
}

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
