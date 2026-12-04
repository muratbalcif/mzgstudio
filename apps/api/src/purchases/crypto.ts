/** Hash / encrypt purchase tokens. Never log plaintext tokens or credentials. */

export async function hashToken(token: string, salt: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${token}`));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function bytesFromSecret(secret: string): Uint8Array {
  try {
    const raw = Uint8Array.from(atob(secret), (c) => c.charCodeAt(0));
    if (raw.byteLength >= 32) return raw.slice(0, 32);
  } catch {
    /* fall through */
  }
  const encoded = new TextEncoder().encode(secret.padEnd(32, "0"));
  return encoded.slice(0, 32);
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

export async function encryptToken(token: string, secret: string): Promise<string> {
  const material = new Uint8Array(bytesFromSecret(secret));
  const key = await crypto.subtle.importKey("raw", material, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(token));
  const packed = new Uint8Array(iv.byteLength + cipher.byteLength);
  packed.set(iv, 0);
  packed.set(new Uint8Array(cipher), iv.byteLength);
  return toBase64(packed);
}

export async function decryptToken(payload: string, secret: string): Promise<string> {
  const packed = fromBase64(payload);
  const iv = packed.slice(0, 12);
  const data = packed.slice(12);
  const material = new Uint8Array(bytesFromSecret(secret));
  const key = await crypto.subtle.importKey("raw", material, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
  return new TextDecoder().decode(plain);
}
