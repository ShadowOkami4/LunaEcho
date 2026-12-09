import type { DatabaseConnection } from "@lunaecho/db";
import { createTestDatabase, resetTestDatabase } from "@lunaecho/db/testing";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import {
  describeRefusal,
  DrizzleVoiceRoomRepository,
  VoiceRoomRefusalRecorder,
  type VoiceRoomRefusal,
} from "../src/index.js";

describe("VoiceRoomRefusalRecorder", () => {
  function recorder() {
    let now = new Date("2026-12-09T12:00:00.000Z").getTime();
    const saved: VoiceRoomRefusal[] = [];
    const subject = new VoiceRoomRefusalRecorder(
      {
        saveRefusal: (refusal) => {
          saved.push(refusal);
          return Promise.resolve();
        },
      },
      { clock: () => new Date(now) },
    );
    return {
      advance: (milliseconds: number) => {
        now += milliseconds;
      },
      saved,
      subject,
    };
  }

  it("writes at most once per guild per minute", async () => {
    const { advance, saved, subject } = recorder();

    await expect(
      subject.record("guild-1", {
        kind: "creation-refused",
        missing: ["MoveMembers"],
        reason: "missing-permissions",
      }),
    ).resolves.toBe(true);
    await expect(
      subject.record("guild-1", { kind: "creation-refused", reason: "cooldown" }),
    ).resolves.toBe(false);
    // Another guild has its own minute.
    await expect(
      subject.record("guild-2", { kind: "creation-refused", reason: "module-off" }),
    ).resolves.toBe(true);

    advance(60_000);
    await expect(
      subject.record("guild-1", { kind: "creation-refused", reason: "limit-reached" }),
    ).resolves.toBe(true);

    expect(saved).toEqual([
      {
        guildId: "guild-1",
        missingPermissions: ["MoveMembers"],
        reason: "missing-permissions",
        refusedAt: new Date("2026-12-09T12:00:00.000Z"),
      },
      {
        guildId: "guild-2",
        missingPermissions: [],
        reason: "module-off",
        refusedAt: new Date("2026-12-09T12:00:00.000Z"),
      },
      {
        guildId: "guild-1",
        missingPermissions: [],
        reason: "limit-reached",
        refusedAt: new Date("2026-12-09T12:01:00.000Z"),
      },
    ]);
  });

  it("ignores events that are not refusals", async () => {
    const { saved, subject } = recorder();

    await expect(
      subject.record("guild-1", { channelId: "room", kind: "room-deleted" }),
    ).resolves.toBe(false);
    await expect(
      subject.record("guild-1", { kind: "creation-refused", reason: "member-left" }),
    ).resolves.toBe(true);
    expect(saved).toHaveLength(1);
  });
});

describe("describeRefusal", () => {
  it("explains every reason in plain words", () => {
    expect(describeRefusal({ missingPermissions: [], reason: "module-off" })).toMatch(
      /switched off/,
    );
    expect(
      describeRefusal({
        missingPermissions: ["MoveMembers", "ManageRoles"],
        reason: "missing-permissions",
      }),
    ).toBe(
      "LunaEcho lacks permissions it needs in the lobby's category: Move Members, Manage Permissions.",
    );
  });
});

describe("DrizzleVoiceRoomRepository refusals", () => {
  let connection: DatabaseConnection;
  let repository: DrizzleVoiceRoomRepository;

  beforeAll(async () => {
    connection = await createTestDatabase();
    repository = new DrizzleVoiceRoomRepository(connection.db);
  });

  afterEach(async () => {
    await resetTestDatabase(connection.db);
  });

  afterAll(async () => {
    await connection.close();
  });

  it("keeps only the latest refusal per guild", async () => {
    await expect(repository.lastRefusal("guild-1")).resolves.toBeUndefined();

    await repository.saveRefusal({
      guildId: "guild-1",
      missingPermissions: ["Connect"],
      reason: "missing-permissions",
      refusedAt: new Date("2026-12-09T12:00:00.000Z"),
    });
    await repository.saveRefusal({
      guildId: "guild-1",
      missingPermissions: [],
      reason: "cooldown",
      refusedAt: new Date("2026-12-09T12:05:00.000Z"),
    });

    await expect(repository.lastRefusal("guild-1")).resolves.toEqual({
      guildId: "guild-1",
      missingPermissions: [],
      reason: "cooldown",
      refusedAt: new Date("2026-12-09T12:05:00.000Z"),
    });
    await expect(repository.lastRefusal("guild-2")).resolves.toBeUndefined();
  });
});
