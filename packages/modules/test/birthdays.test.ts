import type { DatabaseConnection } from "@lunaecho/db";
import { createTestDatabase, resetTestDatabase } from "@lunaecho/db/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  BirthdayInputError,
  birthdaysOn,
  BirthdayService,
  localDate,
  renderBirthdayMessage,
} from "../src/index.js";

describe("birthday dates", () => {
  it("reads the calendar date in the server's time zone", () => {
    const moment = new Date("2026-03-01T23:30:00.000Z");

    expect(localDate("UTC", moment)).toEqual({ day: 1, month: 3, year: 2026 });
    expect(localDate("Europe/Berlin", moment)).toEqual({ day: 2, month: 3, year: 2026 });
    expect(localDate("America/New_York", moment)).toEqual({ day: 1, month: 3, year: 2026 });
  });

  it("celebrates 29 February on the 28th in years without one", () => {
    expect(birthdaysOn({ day: 28, month: 2, year: 2027 })).toEqual([
      { day: 28, month: 2 },
      { day: 29, month: 2 },
    ]);
    expect(birthdaysOn({ day: 28, month: 2, year: 2028 })).toEqual([{ day: 28, month: 2 }]);
  });

  it("names everyone celebrating in one message", () => {
    expect(renderBirthdayMessage(null, ["a"])).toBe("Happy birthday, <@a>! 🎂");
    expect(renderBirthdayMessage("🎉 {user}", ["a", "b", "c"])).toBe("🎉 <@a>, <@b> and <@c>");
  });
});

describe("BirthdayService", () => {
  let connection: DatabaseConnection;
  let now: Date;
  let service: BirthdayService;

  beforeAll(async () => {
    connection = await createTestDatabase();
    service = new BirthdayService(connection.db, () => now);
  });

  beforeEach(() => {
    now = new Date("2026-06-15T08:00:00.000Z");
  });

  afterEach(async () => {
    await resetTestDatabase(connection.db);
    service.invalidate("guild-1");
    service.invalidate("guild-2");
  });

  afterAll(async () => {
    await connection.close();
  });

  async function configure(guildId: string, roleId: string | null = "birthday-role") {
    await service.saveSettings(
      {
        channelId: "general",
        guildId,
        message: null,
        panelChannelId: null,
        roleId,
        timeZone: "Pacific/Auckland",
      },
      "admin",
    );
  }

  it("rejects dates and settings that do not exist", async () => {
    await expect(service.set("guild-1", "alice", 2, 30)).rejects.toThrow(BirthdayInputError);
    await expect(service.set("guild-1", "alice", 13, 1)).rejects.toThrow(BirthdayInputError);
    await expect(service.set("guild-1", "alice", 2, 29)).resolves.toBeUndefined();
    await expect(
      service.saveSettings(
        {
          channelId: null,
          guildId: "guild-1",
          message: null,
          panelChannelId: null,
          roleId: null,
          timeZone: "Mars/Olympus",
        },
        "admin",
      ),
    ).rejects.toThrow(BirthdayInputError);
  });

  it("celebrates each birthday once a year, in the server's time zone", async () => {
    await configure("guild-1");
    // Auckland is 12 hours ahead: 15 June 20:00 UTC is already 16 June there.
    await service.set("guild-1", "alice", 6, 16);
    await service.set("guild-1", "bob", 6, 16);
    await service.set("guild-1", "carol", 6, 17);
    await service.set("guild-2", "dave", 6, 16);

    await expect(service.takeDue()).resolves.toEqual([]);

    now = new Date("2026-06-15T20:00:00.000Z");
    const due = await service.takeDue();
    expect(due).toHaveLength(1);
    expect(due[0]?.guildId).toBe("guild-1");
    expect([...(due[0]?.userIds ?? [])].sort()).toEqual(["alice", "bob"]);
    await expect(service.takeDue()).resolves.toEqual([]);

    // Changing the date to today again does not celebrate twice in one year.
    await service.set("guild-1", "alice", 6, 16);
    await expect(service.takeDue()).resolves.toEqual([]);
  });

  it("takes the birthday role back after 24 hours, or right away when removed", async () => {
    await configure("guild-1");
    await service.set("guild-1", "alice", 6, 16);
    await service.set("guild-1", "bob", 6, 16);
    now = new Date("2026-06-15T20:00:00.000Z");
    await service.takeDue();

    await expect(service.remove("guild-1", "bob")).resolves.toEqual({
      grantedRoleId: "birthday-role",
    });
    await expect(service.remove("guild-1", "bob")).resolves.toBeUndefined();
    await expect(service.takeExpiredRoles()).resolves.toEqual([]);

    now = new Date("2026-06-16T20:00:00.000Z");
    await expect(service.takeExpiredRoles()).resolves.toEqual([
      { guildId: "guild-1", roleId: "birthday-role", userId: "alice" },
    ]);
    await expect(service.takeExpiredRoles()).resolves.toEqual([]);
  });

  it("lists upcoming birthdays from today on, wrapping into next year", async () => {
    await configure("guild-1", null);
    await service.set("guild-1", "january", 1, 5);
    await service.set("guild-1", "july", 7, 1);
    await service.set("guild-1", "today", 6, 15);

    expect((await service.upcoming("guild-1")).map((birthday) => birthday.userId)).toEqual([
      "today",
      "july",
      "january",
    ]);
    await expect(service.count("guild-1")).resolves.toBe(3);
  });
});
