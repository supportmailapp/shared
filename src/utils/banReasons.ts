import * as z from "zod/mini";
import type { IBanReasons } from "$types/database/banRecord.js";

/** Maximum lengths after trimming. */
export const BAN_REASON_LIMITS = { public: 500, private: 1000 } as const;

export const BAN_REASON_REQUIRED_ERROR = "A public reason is required for a ban";

/**
 * Field schemas of the ban reasons, exported so apps can extend their request schemas.
 *
 * Both are optional, because only ban actions need a reason. Combine them with `hasRequiredBanReason`.
 */
export const BanReasonFields = {
  publicReason: z.optional(
    z
      .string()
      .check(
        z.trim(),
        z.maxLength(
          BAN_REASON_LIMITS.public,
          `Public reason must be at most ${BAN_REASON_LIMITS.public} characters`,
        ),
      ),
  ),
  privateReason: z.optional(
    z
      .string()
      .check(
        z.trim(),
        z.maxLength(
          BAN_REASON_LIMITS.private,
          `Private reason must be at most ${BAN_REASON_LIMITS.private} characters`,
        ),
      ),
  ),
};

/** True unless `action` is `ban_reporter` or `ban_guild` and the trimmed public reason is empty. */
export function hasRequiredBanReason(v: { action?: string; publicReason?: string }): boolean {
  const isBan = v.action === "ban_reporter" || v.action === "ban_guild";
  return !isBan || !!v.publicReason?.trim();
}

/** Trims. `null` if the public reason is empty or a limit is exceeded. An empty private reason becomes `null`. */
export function parseBanReasons(v: {
  publicReason?: string | null;
  privateReason?: string | null;
}): IBanReasons | null {
  const publicReason = v.publicReason?.trim() ?? "";
  const privateReason = v.privateReason?.trim() ?? "";
  if (!publicReason || publicReason.length > BAN_REASON_LIMITS.public) return null;
  if (privateReason.length > BAN_REASON_LIMITS.private) return null;
  return { publicReason, privateReason: privateReason || null };
}
