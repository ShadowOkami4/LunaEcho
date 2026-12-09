import type { DatabaseConnection } from "@lunaecho/db";
import { createTestDatabase, resetTestDatabase } from "@lunaecho/db/testing";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import {
  decideStarboard,
  isStarboardEmoji,
  normalizeStarboardEmoji,
  StarboardInputError,
  StarboardService,
  type StarboardPost,
} from "../src/index.js";

describe("starboard rules", () => {
  it("posts at the threshold and removes the copy below it", () => {
    expect(decideStarboard(2, 3, false)).toBe("none");
    expect(decideStarboard(3, 3, false)).toBe("create");
    expect(decideStarboard(5, 3, true)).toBe("update");
    expect(decideStarboard(2, 3, true)).toBe("remove");
  });

  it("accepts Unicode and custom emoji and rejects text", () => {
    expect(normalizeStarboardEmoji(" ⭐ ")).toBe("⭐");
    expect(normalizeStarboardEmoji("")).toBe("⭐");
    expect(normalizeStarboardEmoji("🇩🇪")).toBe("🇩🇪");
    expect(normalizeStarboardEmoji("<:luna:123456789012345678>")).toBe("123456789012345678");
    expect(normalizeStarboardEmoji("<a:spin:123456789012345678>")).toBe("123456789012345678");
    expect(() => normalizeStarboardEmoji("star")).toThrow(StarboardInputError);
    expect(() => normalizeStarboardEmoji("⭐ ⭐")).toThrow(StarboardInputError);
  });

  it("matches custom emoji by id and Unicode emoji by name", () => {
    expect(isStarboardEmoji("⭐", { id: null, name: "⭐" })).toBe(true);
    expect(isStarboardEmoji("⭐", { id: "1", name: "⭐" })).toBe(false);
    expect(isStarboardEmoji("123456789012345678", { id: "123456789012345678", name: "luna" })).toBe(
      true,
    );
  });
});

describe("StarboardService", () => {
  let connection: DatabaseConnection;
  let service: StarboardService;

  beforeAll(async () => {
    connection = await createTestDatabase();
    service = new StarboardService(connection.db);
  });

  afterEach(async () => {
    await resetTestDatabase(connection.db);
    service.invalidate("guild-1");
  });

  afterAll(async () => {
    await connection.close();
  });

  it("is off until a channel is chosen", async () => {
    const settings = await service.get("guild-1");

    expect(settings.channelId).toBeNull();
    expect(settings.threshold).toBe(3);
    expect(settings.emoji).toBe("⭐");
  });

  it("saves settings, normalizing the emoji and deduplicating ignored channels", async () => {
    await service.save(
      {
        channelId: "stars",
        emoji: "<:luna:123456789012345678>",
        guildId: "guild-1",
        ignoredChannelIds: ["staff", "staff"],
        selfStar: true,
        threshold: 5,
      },
      "admin",
    );

    await expect(service.get("guild-1")).resolves.toEqual({
      channelId: "stars",
      emoji: "123456789012345678",
      guildId: "guild-1",
      ignoredChannelIds: ["staff"],
      selfStar: true,
      threshold: 5,
    });
  });

  it("rejects thresholds outside the allowed range", async () => {
    const settings = await service.get("guild-1");

    await expect(service.save({ ...settings, threshold: 0 }, "admin")).rejects.toThrow(
      StarboardInputError,
    );
    await expect(service.save({ ...settings, threshold: 2.5 }, "admin")).rejects.toThrow(
      StarboardInputError,
    );
  });

  it("tracks a reposted message through its life", async () => {
    const post: StarboardPost = {
      authorId: "author",
      guildId: "guild-1",
      sourceChannelId: "general",
      sourceMessageId: "message-1",
      starboardChannelId: "stars",
      starboardMessageId: "copy-1",
      stars: 3,
    };

    await service.savePost(post);
    await service.setStars("guild-1", "message-1", 7);
    await expect(service.findPost("guild-1", "message-1")).resolves.toEqual({ ...post, stars: 7 });

    await service.savePost({ ...post, starboardMessageId: "copy-2", stars: 4 });
    await expect(service.findPost("guild-1", "message-1")).resolves.toMatchObject({
      starboardMessageId: "copy-2",
      stars: 4,
    });

    await service.forgetStarboardMessage("guild-1", "copy-2");
    await expect(service.findPost("guild-1", "message-1")).resolves.toBeUndefined();

    await service.savePost(post);
    await service.deletePost("guild-1", "message-1");
    await expect(service.findPost("guild-1", "message-1")).resolves.toBeUndefined();
  });
});
