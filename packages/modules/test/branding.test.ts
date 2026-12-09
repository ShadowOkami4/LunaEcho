import { loadImage } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";

import {
  lunaEmojiNamePattern,
  lunaEmojiNames,
  lunaEmojiSize,
  lunaEmojiUploadName,
  rankCardSize,
  renderLunaEmoji,
  renderRankCard,
} from "../src/index.js";

describe("LunaEcho emojis", () => {
  it("gives every emoji a valid Discord name with the current version", () => {
    for (const name of lunaEmojiNames) {
      const uploadName = lunaEmojiUploadName(name);
      expect(uploadName).toMatch(/^[a-z0-9_]{2,32}$/);
      expect(uploadName).toMatch(lunaEmojiNamePattern);
    }
    expect(new Set(lunaEmojiNames.map(lunaEmojiUploadName)).size).toBe(lunaEmojiNames.length);
  });

  it("renders each emoji as a square PNG well under Discord's 256 KB limit", async () => {
    for (const name of lunaEmojiNames) {
      const png = await renderLunaEmoji(name);
      const image = await loadImage(png);
      expect([image.width, image.height]).toEqual([lunaEmojiSize, lunaEmojiSize]);
      expect(png.length).toBeLessThan(256_000);
    }
  });
});

describe("rank card", () => {
  it("draws a card without an avatar, with a full and an empty bar", async () => {
    for (const current of [0, 100, 250]) {
      const png = await renderRankCard({
        displayName: "Okami",
        level: 3,
        progress: { current, needed: 100 },
        rank: undefined,
        totalXp: 1_234,
      });
      const image = await loadImage(png);
      expect([image.width, image.height]).toEqual([rankCardSize.width, rankCardSize.height]);
    }
  });
});
