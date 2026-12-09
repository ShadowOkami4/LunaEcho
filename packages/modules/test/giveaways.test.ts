import type { DatabaseConnection } from "@lunaecho/db";
import { createTestDatabase, resetTestDatabase } from "@lunaecho/db/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  drawWinners,
  GiveawayInputError,
  GiveawayService,
  maximumRunningGiveaways,
  type GiveawayInput,
} from "../src/index.js";

const base: GiveawayInput = {
  channelId: "giveaways",
  description: "",
  durationMinutes: 60,
  guildId: "guild-1",
  hostId: "host",
  prize: "Nitro",
  requiredRoleId: null,
  winnerCount: 2,
};

describe("drawWinners", () => {
  it("picks distinct winners and never more than there are entrants", () => {
    expect(drawWinners(["a", "b", "c"], 2, () => 0)).toEqual(["a", "b"]);
    expect(drawWinners(["a", "a", "b"], 5, () => 0)).toEqual(["a", "b"]);
    expect(drawWinners([], 3)).toEqual([]);
  });
});

describe("GiveawayService", () => {
  let connection: DatabaseConnection;
  let now: Date;
  let service: GiveawayService;

  beforeAll(async () => {
    connection = await createTestDatabase();
    service = new GiveawayService(
      connection.db,
      () => now,
      () => 0,
    );
  });

  afterEach(async () => {
    await resetTestDatabase(connection.db);
  });

  afterAll(async () => {
    await connection.close();
  });

  beforeEach(() => {
    now = new Date("2026-12-01T12:00:00.000Z");
  });

  it("validates prize, winners, and duration", async () => {
    await expect(service.create({ ...base, prize: "  " })).rejects.toThrow(GiveawayInputError);
    await expect(service.create({ ...base, winnerCount: 0 })).rejects.toThrow(GiveawayInputError);
    await expect(service.create({ ...base, durationMinutes: 0 })).rejects.toThrow(
      GiveawayInputError,
    );
    await expect(service.create({ ...base, durationMinutes: 60 * 24 * 31 })).rejects.toThrow(
      GiveawayInputError,
    );
  });

  it("limits how many giveaways a server runs at once", async () => {
    for (let index = 0; index < maximumRunningGiveaways; index += 1) {
      await service.create(base);
    }

    await expect(service.create(base)).rejects.toThrow(GiveawayInputError);
    await expect(service.create({ ...base, guildId: "guild-2" })).resolves.toMatchObject({
      status: "running",
    });
  });

  it("toggles entries and closes them when the giveaway ends", async () => {
    const giveaway = await service.create(base);

    await expect(service.toggleEntry("guild-1", giveaway.id, "alice")).resolves.toBe("entered");
    await expect(service.toggleEntry("guild-1", giveaway.id, "alice")).resolves.toBe("left");
    await expect(service.toggleEntry("guild-1", giveaway.id, "alice")).resolves.toBe("entered");
    await expect(service.toggleEntry("guild-2", giveaway.id, "alice")).resolves.toBe("missing");
    await expect(service.countEntries(giveaway.id)).resolves.toBe(1);

    now = new Date(giveaway.endsAt.getTime());
    await expect(service.toggleEntry("guild-1", giveaway.id, "bob")).resolves.toBe("closed");
  });

  it("ends due giveaways once, with only eligible winners, and rerolls without repeats", async () => {
    const giveaway = await service.create(base);

    for (const userId of ["alice", "bob", "carol", "dave"]) {
      await service.toggleEntry("guild-1", giveaway.id, userId);
    }

    await expect(service.listDue()).resolves.toEqual([]);
    now = new Date(giveaway.endsAt.getTime() + 1);
    expect((await service.listDue()).map((due) => due.id)).toEqual([giveaway.id]);

    const ended = await service.end("guild-1", giveaway.id, (userIds) =>
      Promise.resolve(userIds.filter((userId) => userId !== "alice")),
    );
    expect(ended?.status).toBe("ended");
    expect(ended?.winnerIds).toHaveLength(2);
    expect(ended?.winnerIds).not.toContain("alice");
    await expect(service.end("guild-1", giveaway.id)).resolves.toBeUndefined();

    const rerolled = await service.reroll("guild-1", giveaway.id);
    expect(rerolled?.winnerIds).toHaveLength(2);
    expect(rerolled?.winnerIds.some((userId) => ended?.winnerIds.includes(userId))).toBe(false);
  });

  it("cancels only running giveaways", async () => {
    const giveaway = await service.create(base);

    await expect(service.cancel("guild-1", giveaway.id)).resolves.toMatchObject({
      status: "cancelled",
    });
    await expect(service.cancel("guild-1", giveaway.id)).resolves.toBeUndefined();
    await expect(service.end("guild-1", giveaway.id)).resolves.toBeUndefined();
  });
});
