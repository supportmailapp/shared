import { describe, expect, it } from "vitest";
import * as z from "zod/mini";
import { BanReasonFields, hasRequiredBanReason, parseBanReasons } from "./banReasons.js";

describe("parseBanReasons", () => {
  it("trims, and turns an empty private reason into null", () => {
    expect(parseBanReasons({ publicReason: " Spam ", privateReason: "  " })).toEqual({
      publicReason: "Spam",
      privateReason: null,
    });
  });

  it("keeps a trimmed private reason", () => {
    expect(parseBanReasons({ publicReason: "Spam", privateReason: " Alt of a banned user " })).toEqual({
      publicReason: "Spam",
      privateReason: "Alt of a banned user",
    });
  });

  it("refuses a missing or blank public reason", () => {
    expect(parseBanReasons({})).toBeNull();
    expect(parseBanReasons({ publicReason: null, privateReason: null })).toBeNull();
    expect(parseBanReasons({ publicReason: "   ", privateReason: "x" })).toBeNull();
  });

  it("enforces the limits after trimming", () => {
    expect(parseBanReasons({ publicReason: ` ${"a".repeat(500)} ` })).not.toBeNull();
    expect(parseBanReasons({ publicReason: "a".repeat(501) })).toBeNull();
    expect(parseBanReasons({ publicReason: "a", privateReason: "b".repeat(1000) })).not.toBeNull();
    expect(parseBanReasons({ publicReason: "a", privateReason: "b".repeat(1001) })).toBeNull();
  });
});

describe("hasRequiredBanReason", () => {
  it("only ban actions need a reason", () => {
    expect(hasRequiredBanReason({ action: "ban_guild" })).toBe(false);
    expect(hasRequiredBanReason({ action: "ban_reporter", publicReason: "  " })).toBe(false);
    expect(hasRequiredBanReason({ action: "ban_guild", publicReason: "Spam" })).toBe(true);
    expect(hasRequiredBanReason({ action: "ignored" })).toBe(true);
    expect(hasRequiredBanReason({})).toBe(true); // resync
  });
});

describe("BanReasonFields", () => {
  const schema = z.object(BanReasonFields);

  it("trims, and accepts missing reasons", () => {
    expect(schema.parse({ publicReason: " Spam ", privateReason: " Alt " })).toEqual({
      publicReason: "Spam",
      privateReason: "Alt",
    });
    expect(schema.parse({})).toEqual({});
  });

  it("enforces the limits after trimming", () => {
    expect(schema.safeParse({ publicReason: ` ${"a".repeat(500)} ` }).success).toBe(true);
    expect(schema.safeParse({ publicReason: "a".repeat(501) }).success).toBe(false);
    expect(schema.safeParse({ privateReason: "b".repeat(1001) }).success).toBe(false);
  });
});
