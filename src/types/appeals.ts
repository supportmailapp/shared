// Types of the connector between the appeals app, `sm-api` and `helper`.
// Timestamps are ISO 8601 strings.

export type AppealEntityType = "user" | "guild";

export interface AppealBan {
  banId: string;
  entityType: AppealEntityType;
  entityId: string;
  entityName: string | null;
  publicReason: string | null;
  bannedAt: string;
}

/** Staff view of a ban. `privateReason` and `bannedBy` must never reach an appellant. */
export interface AppealBanDetails extends AppealBan {
  privateReason: string | null;
  bannedBy: string | null;
  active: boolean;
  liftedAt: string | null;
  earlierBans: { bannedAt: string; liftedAt: string | null; publicReason: string | null }[];
}

export interface LookupBansRequest {
  userId: string;
  /** At most 200. */
  guildIds: string[];
}

export interface LiftBanRequest {
  appealNumber: number;
  staffUserId: string;
}

export interface LiftBanResponse {
  lifted: true;
  alreadyLifted: boolean;
}

export type HelperAction = "reply" | "approve" | "decline" | "retry" | "user-reply";

export interface HelperInteraction {
  interactionId: string;
  action: HelperAction;
  appealId: number;
  userId: string;
  text: string | null;
}

export type HelperResponse = { ok: true; message: string } | { ok: false; error: string };
