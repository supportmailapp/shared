import { beforeAll, describe, expect, it, vi } from "vitest";
import { importSigningKey, importVerifyKey, signRequest, verifyRequest, type SignedRequest } from "./index.js";

const NOW = 1_800_000_000_000;
const req: SignedRequest = { method: "POST", path: "/appeals/lift", body: '{"appealNumber":1,"note":"ü"}' };

const toBase64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));

let signingKey: CryptoKey;
let verifyKey: CryptoKey;

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  signingKey = await importSigningKey(toBase64(await crypto.subtle.exportKey("pkcs8", pair.privateKey)));
  verifyKey = await importVerifyKey(toBase64(await crypto.subtle.exportKey("spki", pair.publicKey)));
});

/** In-memory nonce store, as a consumer would implement it. */
function nonceStore() {
  const seen = new Map<string, number>();
  return vi.fn(async (nonce: string, expiresAt: number) => {
    if (seen.has(nonce)) return false;
    seen.set(nonce, expiresAt);
    return true;
  });
}

async function signed(now = NOW) {
  return { ...req, headers: new Headers(await signRequest(signingKey, req, now)) };
}

const rejected = (reason: string) => ({ ok: false, reason });

describe("signed requests", () => {
  it("verifies its own signature", async () => {
    expect(await verifyRequest(verifyKey, await signed(), nonceStore(), NOW)).toEqual({ ok: true });
  });

  it("uses the current time and a fresh nonce by default", async () => {
    const first = await signRequest(signingKey, req);
    const second = await signRequest(signingKey, req);
    expect(first["X-Appeals-Nonce"]).not.toBe(second["X-Appeals-Nonce"]);
    const headers = new Headers(first);
    expect(await verifyRequest(verifyKey, { ...req, headers }, nonceStore())).toEqual({ ok: true });
  });

  it("sends the signature as raw r and s", async () => {
    const headers = (await signed()).headers;
    expect(atob(headers.get("X-Appeals-Signature")!)).toHaveLength(64);
  });

  it.each([
    ["method", { method: "PUT" }],
    ["path", { path: "/appeals/lookup" }],
    ["body", { body: '{"appealNumber":2,"note":"ü"}' }],
  ])("rejects a changed %s", async (_, change) => {
    const request = { ...(await signed()), ...change };
    expect(await verifyRequest(verifyKey, request, nonceStore(), NOW)).toEqual(rejected("signature"));
  });

  it.each([
    ["X-Appeals-Timestamp", String(NOW + 1)],
    ["X-Appeals-Nonce", "another-nonce"],
  ])("rejects a changed %s", async (header, value) => {
    const request = await signed();
    request.headers.set(header, value);
    expect(await verifyRequest(verifyKey, request, nonceStore(), NOW)).toEqual(rejected("signature"));
  });

  it.each([NOW + 31_000, NOW - 31_000])("is stale when verified at %i", async (now) => {
    expect(await verifyRequest(verifyKey, await signed(), nonceStore(), now)).toEqual(rejected("stale"));
  });

  it.each([NOW + 30_000, NOW - 30_000])("is accepted when verified at %i", async (now) => {
    expect(await verifyRequest(verifyKey, await signed(), nonceStore(), now)).toEqual({ ok: true });
  });

  it.each(["soon", "1.8e12", `${NOW}.5`, "-1", "9".repeat(400)])(
    "treats the timestamp %s as stale",
    async (timestamp) => {
      const request = await signed();
      request.headers.set("X-Appeals-Timestamp", timestamp);
      expect(await verifyRequest(verifyKey, request, nonceStore(), NOW)).toEqual(rejected("stale"));
    },
  );

  it.each(["not base64!", "AAAA"])("never claims the nonce for the signature %s", async (signature) => {
    const request = await signed();
    request.headers.set("X-Appeals-Signature", signature);
    const claim = nonceStore();
    expect(await verifyRequest(verifyKey, request, claim, NOW)).toEqual(rejected("signature"));
    expect(claim).not.toHaveBeenCalled();
  });

  it("rejects the same request twice", async () => {
    const request = await signed();
    const claim = nonceStore();
    expect(await verifyRequest(verifyKey, request, claim, NOW)).toEqual({ ok: true });
    expect(await verifyRequest(verifyKey, request, claim, NOW)).toEqual(rejected("replayed"));
  });

  it.each([NOW - 30_000, NOW, NOW + 30_000])(
    "keeps the nonce past the last moment a request verified at %i can pass",
    async (now) => {
      const claim = nonceStore();
      await verifyRequest(verifyKey, await signed(), claim, now);
      expect(claim.mock.calls[0]![1]).toBeGreaterThan(NOW + 30_000);
    },
  );

  it.each(["X-Appeals-Timestamp", "X-Appeals-Nonce", "X-Appeals-Signature"])(
    "reports a missing %s",
    async (header) => {
      const request = await signed();
      request.headers.delete(header);
      expect(await verifyRequest(verifyKey, request, nonceStore(), NOW)).toEqual(rejected("missing"));
    },
  );
});
