// Signed requests between SupportMail services, with replay protection.
//
// Web Crypto and web globals only (no `node:` imports, no Buffer), so it runs in
// CF Workers, Bun, Node and browsers. The signed message has the same layout as
// in sm-api's orbit auth, but the signature encoding differs (orbit sends DER):
//
//   msg       = METHOD \n path \n timestamp \n nonce \n sha256hex(body)
//   signature = base64(ECDSA P-256 / SHA-256 over msg), raw r and s (not DER)
//
// `timestamp` is Unix time in milliseconds. `path` is signed exactly as passed,
// so both sides must pass the same string.

const TIMESTAMP_HEADER = "X-Appeals-Timestamp";
const NONCE_HEADER = "X-Appeals-Nonce";
const SIGNATURE_HEADER = "X-Appeals-Signature";

const TOLERANCE_MS = 30_000;

const ALGORITHM = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGNATURE_ALGORITHM = { name: "ECDSA", hash: "SHA-256" } as const;

export interface SignedRequest {
  method: string;
  path: string;
  body: string;
}

export type VerifyResult = { ok: true } | { ok: false; reason: "missing" | "stale" | "signature" | "replayed" };

const encoder = new TextEncoder();

const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

const toBase64 = (buffer: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)));

async function message(req: SignedRequest, timestamp: string, nonce: string) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(req.body));
  const bodyHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return encoder.encode([req.method.toUpperCase(), req.path, timestamp, nonce, bodyHash].join("\n"));
}

/** Private key as base64 of its PKCS#8 DER (no PEM header lines). */
export function importSigningKey(pkcs8Base64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("pkcs8", fromBase64(pkcs8Base64), ALGORITHM, false, ["sign"]);
}

/** Public key as base64 of its SPKI DER (no PEM header lines). */
export function importVerifyKey(spkiBase64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("spki", fromBase64(spkiBase64), ALGORITHM, false, ["verify"]);
}

/** Headers X-Appeals-Timestamp, X-Appeals-Nonce, X-Appeals-Signature. */
export async function signRequest(
  key: CryptoKey,
  req: SignedRequest,
  now: number = Date.now(),
): Promise<Record<string, string>> {
  const timestamp = String(now);
  const nonce = crypto.randomUUID();
  const signature = await crypto.subtle.sign(SIGNATURE_ALGORITHM, key, await message(req, timestamp, nonce));
  return {
    [TIMESTAMP_HEADER]: timestamp,
    [NONCE_HEADER]: nonce,
    [SIGNATURE_HEADER]: toBase64(signature),
  };
}

export async function verifyRequest(
  key: CryptoKey,
  req: SignedRequest & { headers: Headers },
  /** Stores the nonce atomically, `false` if it was already used. */
  claimNonce: (nonce: string, expiresAt: number) => Promise<boolean>,
  now: number = Date.now(),
): Promise<VerifyResult> {
  const timestamp = req.headers.get(TIMESTAMP_HEADER);
  const nonce = req.headers.get(NONCE_HEADER);
  const signature = req.headers.get(SIGNATURE_HEADER);
  if (!timestamp || !nonce || !signature) return { ok: false, reason: "missing" };

  const sentAt = /^\d+$/.test(timestamp) ? Number(timestamp) : NaN;
  // Negated so that NaN counts as stale.
  if (!(Math.abs(now - sentAt) <= TOLERANCE_MS)) return { ok: false, reason: "stale" };

  let signatureBytes: Uint8Array<ArrayBuffer>;
  try {
    signatureBytes = fromBase64(signature);
  } catch {
    return { ok: false, reason: "signature" };
  }
  const valid = await crypto.subtle.verify(
    SIGNATURE_ALGORITHM,
    key,
    signatureBytes,
    await message(req, timestamp, nonce),
  );
  if (!valid) return { ok: false, reason: "signature" };

  // Claimed only now, so an unsigned request cannot use up a nonce. The request
  // passes the check above until `sentAt + TOLERANCE_MS`; the second tolerance
  // covers the time between that check and the store reading its own clock.
  if (!(await claimNonce(nonce, sentAt + 2 * TOLERANCE_MS))) return { ok: false, reason: "replayed" };
  return { ok: true };
}
