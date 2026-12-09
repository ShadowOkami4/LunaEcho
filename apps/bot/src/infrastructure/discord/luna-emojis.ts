import { toError, type AppLogger } from "@lunaecho/core";
import {
  lunaEmojiNamePattern,
  lunaEmojiNames,
  lunaEmojiUploadName,
  lunaEmojiVersion,
  renderLunaEmoji,
  type LunaEmojiName,
} from "@lunaecho/modules";
import type { Client } from "discord.js";

/** "<:le1_play:123>" per emoji, once this bot has them; panels fall back to Unicode before that. */
const uploaded = new Map<LunaEmojiName, string>();

/** LunaEcho's emoji, or the Unicode fallback while the set is not uploaded (or failed to). */
export function lunaEmoji(name: LunaEmojiName, fallback: string): string {
  return uploaded.get(name) ?? fallback;
}

/** For tests: forget the uploaded set. */
export function resetLunaEmojis(): void {
  uploaded.clear();
}

/**
 * Makes sure this bot's application owns the current emoji set. Application emojis belong to the
 * bot itself (up to 2,000), so they work in every server without using a server's emoji slots,
 * and every Custom bot uploads its own copy. Older versions of the set are deleted.
 */
export async function syncLunaEmojis(client: Client<true>, logger: AppLogger): Promise<void> {
  const manager = client.application.emojis;
  const existing = await manager.fetch();
  let created = 0;
  let removed = 0;

  for (const emoji of existing.values()) {
    const match = lunaEmojiNamePattern.exec(emoji.name);

    if (match !== null && Number(match[1]) !== lunaEmojiVersion) {
      await emoji.delete().then(
        () => (removed += 1),
        (error: unknown) => {
          logger.warn({ err: toError(error), name: emoji.name }, "Could not delete an old emoji");
        },
      );
    }
  }

  for (const name of lunaEmojiNames) {
    const uploadName = lunaEmojiUploadName(name);
    let emoji = existing.find((candidate) => candidate.name === uploadName);

    if (emoji === undefined) {
      try {
        emoji = await manager.create({ attachment: await renderLunaEmoji(name), name: uploadName });
        created += 1;
      } catch (error) {
        logger.warn({ err: toError(error), name: uploadName }, "Could not upload an emoji");
        continue;
      }
    }

    uploaded.set(name, `<:${uploadName}:${emoji.id}>`);
  }

  logger.info({ created, removed, total: uploaded.size }, "LunaEcho emojis are ready");
}
