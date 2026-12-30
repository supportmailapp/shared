import type { EntityType } from "../utils/enums.js";

export interface IBanReasons {
  /** Shown to the banned person. */
  publicReason: string;
  /** Staff only. Never show it to the banned person. */
  privateReason: string | null;
}

/** `legacy`: the ban is older than ban records. */
export type BanRecordSource = "admin" | "dmReport" | "legacy";

/**
 * History of a global ban. Kept after the ban is lifted.
 *
 * Only the blacklist entry enforces a ban, this record does not.
 */
export interface IBanRecord {
  entityType: EntityType.user | EntityType.guild;
  entityId: string;
  /** Server name at ban time, `null` for users or if unknown. */
  entityName: string | null;
  /** `null`: no reason recorded. */
  publicReason: string | null;
  /** Staff only. Never show it to the banned person. */
  privateReason: string | null;
  bannedBy: string | null;
  bannedAt: Date;
  source: BanRecordSource;
  dmReportId: string | null;
  /** `null` while the ban is active. */
  liftedAt: Date | null;
  liftedBy: string | null;
  /** Set when an appeal lifted the ban. */
  appealNumber: number | null;
}
