import { ExpiringCache, type Clock } from "@lunaecho/core";

import type { VoiceRoomEvent } from "./voice-room-service.js";

export type VoiceRoomRefusalReason = Extract<
  VoiceRoomEvent,
  { kind: "creation-refused" }
>["reason"];

/** Why the last voice room in a guild was not opened. */
export type VoiceRoomRefusal = Readonly<{
  guildId: string;
  /** Discord permission names, only for "missing-permissions". */
  missingPermissions: readonly string[];
  reason: VoiceRoomRefusalReason;
  refusedAt: Date;
}>;

export interface VoiceRoomRefusalStore {
  lastRefusal(guildId: string): Promise<VoiceRoomRefusal | undefined>;
  saveRefusal(refusal: VoiceRoomRefusal): Promise<void>;
}

/** A busy lobby refuses many joins in a row; one write a minute per guild is plenty. */
export const refusalWriteIntervalMilliseconds = 60_000;

/**
 * Keeps the latest refusal per guild for the dashboard. Writes are limited to one per guild per
 * minute so a lobby that keeps refusing does not hammer the database.
 */
export class VoiceRoomRefusalRecorder {
  private readonly clock: Clock;
  private readonly written: ExpiringCache<string, true>;

  public constructor(
    private readonly store: Pick<VoiceRoomRefusalStore, "saveRefusal">,
    options: Readonly<{ clock?: Clock }> = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.written = new ExpiringCache({
      clock: this.clock,
      maximumEntries: 20_000,
      ttlMilliseconds: refusalWriteIntervalMilliseconds,
    });
  }

  /** Returns whether the refusal was written; false while the guild's minute has not passed. */
  public async record(guildId: string, event: VoiceRoomEvent): Promise<boolean> {
    if (event.kind !== "creation-refused" || this.written.get(guildId) !== undefined) {
      return false;
    }

    // Claimed before the write, so concurrent refusals of one guild cannot both write.
    this.written.set(guildId, true);
    await this.store.saveRefusal({
      guildId,
      missingPermissions: event.reason === "missing-permissions" ? event.missing : [],
      reason: event.reason,
      refusedAt: this.clock(),
    });
    return true;
  }
}

const reasonText: Readonly<Record<VoiceRoomRefusalReason, string>> = {
  cooldown: "The member opened another room moments before, so they had to wait a few seconds.",
  "limit-reached": "The server already had as many voice rooms open as its plan allows.",
  "member-left": "The member left the lobby before their room was ready.",
  "missing-permissions": "LunaEcho lacks permissions it needs in the lobby's category",
  "module-off": "The Voice rooms module is switched off, or the plan does not include it.",
};

export function isRefusalReason(value: string): value is VoiceRoomRefusalReason {
  return Object.hasOwn(reasonText, value);
}

/** The refusal in plain words for server admins. */
export function describeRefusal(
  refusal: Pick<VoiceRoomRefusal, "missingPermissions" | "reason">,
): string {
  if (refusal.reason !== "missing-permissions") {
    return reasonText[refusal.reason];
  }

  return refusal.missingPermissions.length === 0
    ? `${reasonText["missing-permissions"]}.`
    : `${reasonText["missing-permissions"]}: ${refusal.missingPermissions
        .map(permissionLabel)
        .join(", ")}.`;
}

/** "ManageChannels" → "Manage Channels"; Discord calls ManageRoles "Manage Permissions" on channels. */
export function permissionLabel(name: string): string {
  if (name === "ManageRoles") {
    return "Manage Permissions";
  }

  if (name === "Stream") {
    return "Video";
  }

  return name.replace(/([a-z])([A-Z])/g, "$1 $2");
}
