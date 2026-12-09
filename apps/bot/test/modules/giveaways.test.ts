import type { Giveaway } from "@lunaecho/modules";
import { describe, expect, it } from "vitest";

import { createGiveawayMessage } from "../../src/modules/giveaways/giveaways-module.js";

const running: Giveaway = {
  channelId: "giveaways",
  createdAt: new Date("2026-12-01T12:00:00.000Z"),
  description: "Thanks for 1,000 members!",
  endedAt: null,
  endsAt: new Date("2026-12-02T12:00:00.000Z"),
  guildId: "guild-1",
  hostId: "host",
  id: 7,
  messageId: null,
  prize: "Nitro",
  requiredRoleId: "vip",
  status: "running",
  winnerCount: 2,
  winnerIds: [],
};

function text(giveaway: Giveaway, entries: number): string {
  return JSON.stringify(
    createGiveawayMessage(giveaway, entries).components.map((component) => component.toJSON()),
  );
}

describe("createGiveawayMessage", () => {
  it("shows a join button, the end time, and the role requirement while running", () => {
    const json = text(running, 1);

    expect(json).toContain("giveaway:join:7");
    expect(json).toContain("<t:1796212800:R>");
    expect(json).toContain("2 winners · 1 entry");
    expect(json).toContain("<@&vip>");
    expect(createGiveawayMessage(running, 1).allowedMentions).toEqual({ parse: [] });
  });

  it("lists winners and drops the button once ended", () => {
    const json = text({ ...running, status: "ended", winnerIds: ["alice", "bob"] }, 5);

    expect(json).toContain("**Winners:** <@alice>, <@bob>");
    expect(json).not.toContain("giveaway:join");
  });

  it("says so when nobody entered or it was cancelled", () => {
    expect(text({ ...running, status: "ended" }, 0)).toContain("Ended without entries.");
    expect(text({ ...running, status: "cancelled" }, 0)).toContain("was cancelled");
  });
});
