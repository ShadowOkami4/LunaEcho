import { ExpiringCache, type Clock } from "@lunaecho/core";
import { starboardPosts, starboardSettings, type LunaDatabase } from "@lunaecho/db";
import { and, eq } from "drizzle-orm";

export type StarboardSettings = Readonly<{
  /** Where popular messages are reposted; null switches the starboard off. */
  channelId: string | null;
  /** A Unicode emoji, or the id of a custom emoji. */
  emoji: string;
  guildId: string;
  /** Messages in these channels are never reposted. */
  ignoredChannelIds: readonly string[];
  /** Whether a star from the message's own author counts. */
  selfStar: boolean;
  /** Stars a message needs to reach the starboard. */
  threshold: number;
}>;

export type StarboardPost = Readonly<{
  authorId: string;
  guildId: string;
  sourceChannelId: string;
  sourceMessageId: string;
  starboardChannelId: string;
  starboardMessageId: string;
  stars: number;
}>;

/** What to do with a message's starboard copy after its stars changed. */
export type StarboardDecision = "create" | "none" | "remove" | "update";

export const defaultStarboardEmoji = "⭐";
export const minimumStarboardThreshold = 1;
export const maximumStarboardThreshold = 100;
export const maximumStarboardIgnoredChannels = 50;

export class StarboardInputError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "StarboardInputError";
  }
}

function defaultsFor(guildId: string): StarboardSettings {
  return {
    channelId: null,
    emoji: defaultStarboardEmoji,
    guildId,
    ignoredChannelIds: [],
    selfStar: false,
    threshold: 3,
  };
}

const customEmojiPattern = /^<a?:\w{2,32}:(\d{17,20})>$/u;
const snowflakePattern = /^\d{17,20}$/u;
const pictographicPattern = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

/**
 * Accepts a Unicode emoji, a custom emoji as Discord writes it (`<:name:id>`), or a custom emoji
 * id, and returns what is stored: the emoji itself or the id.
 */
export function normalizeStarboardEmoji(input: string): string {
  const value = input.trim();

  if (value.length === 0) {
    return defaultStarboardEmoji;
  }

  const custom = customEmojiPattern.exec(value);

  if (custom?.[1] !== undefined) {
    return custom[1];
  }

  if (snowflakePattern.test(value)) {
    return value;
  }

  if (value.length > 16 || /\s/u.test(value) || !pictographicPattern.test(value)) {
    throw new StarboardInputError("Use one emoji, such as ⭐, or a custom emoji of this server.");
  }

  return value;
}

/** Whether a reaction's emoji is the starboard emoji. Custom emoji match by id. */
export function isStarboardEmoji(
  setting: string,
  emoji: Readonly<{ id: string | null; name: string | null }>,
): boolean {
  return emoji.id === null ? emoji.name === setting : emoji.id === setting;
}

/**
 * A message joins the starboard at the threshold, and leaves it again when it falls below. A
 * message that never reached it is left alone.
 */
export function decideStarboard(
  stars: number,
  threshold: number,
  alreadyPosted: boolean,
): StarboardDecision {
  if (stars >= threshold) {
    return alreadyPosted ? "update" : "create";
  }

  return alreadyPosted ? "remove" : "none";
}

/** Settings and reposted messages of the starboard module. */
export class StarboardService {
  private readonly cache: ExpiringCache<string, StarboardSettings>;

  public constructor(
    private readonly database: LunaDatabase,
    private readonly clock: Clock = () => new Date(),
  ) {
    this.cache = new ExpiringCache({ clock, maximumEntries: 10_000, ttlMilliseconds: 60_000 });
  }

  public invalidate(guildId: string): void {
    this.cache.delete(guildId);
  }

  public async get(guildId: string): Promise<StarboardSettings> {
    const cached = this.cache.get(guildId);

    if (cached !== undefined) {
      return cached;
    }

    const [row] = await this.database
      .select()
      .from(starboardSettings)
      .where(eq(starboardSettings.guildId, guildId));
    const settings: StarboardSettings =
      row === undefined
        ? defaultsFor(guildId)
        : {
            channelId: row.channelId,
            emoji: row.emoji,
            guildId,
            ignoredChannelIds: row.ignoredChannelIds,
            selfStar: row.selfStar,
            threshold: row.threshold,
          };
    this.cache.set(guildId, settings);
    return settings;
  }

  public async save(settings: StarboardSettings, actorId: string): Promise<void> {
    if (
      !Number.isInteger(settings.threshold) ||
      settings.threshold < minimumStarboardThreshold ||
      settings.threshold > maximumStarboardThreshold
    ) {
      throw new StarboardInputError(
        `Choose between ${minimumStarboardThreshold} and ${maximumStarboardThreshold} stars.`,
      );
    }

    const values = {
      channelId: settings.channelId,
      emoji: normalizeStarboardEmoji(settings.emoji),
      ignoredChannelIds: [...new Set(settings.ignoredChannelIds)].slice(
        0,
        maximumStarboardIgnoredChannels,
      ),
      selfStar: settings.selfStar,
      threshold: settings.threshold,
      updatedAt: this.clock(),
      updatedBy: actorId,
    };

    await this.database
      .insert(starboardSettings)
      .values({ ...values, guildId: settings.guildId })
      .onConflictDoUpdate({ set: values, target: starboardSettings.guildId });
    this.cache.delete(settings.guildId);
  }

  public async findPost(
    guildId: string,
    sourceMessageId: string,
  ): Promise<StarboardPost | undefined> {
    const [row] = await this.database
      .select()
      .from(starboardPosts)
      .where(
        and(
          eq(starboardPosts.guildId, guildId),
          eq(starboardPosts.sourceMessageId, sourceMessageId),
        ),
      );

    return row === undefined
      ? undefined
      : {
          authorId: row.authorId,
          guildId: row.guildId,
          sourceChannelId: row.sourceChannelId,
          sourceMessageId: row.sourceMessageId,
          starboardChannelId: row.starboardChannelId,
          starboardMessageId: row.starboardMessageId,
          stars: row.stars,
        };
  }

  /** Records a new copy, or replaces the record when the copy was posted again. */
  public async savePost(post: StarboardPost): Promise<void> {
    const now = this.clock();
    const changed = {
      authorId: post.authorId,
      sourceChannelId: post.sourceChannelId,
      starboardChannelId: post.starboardChannelId,
      starboardMessageId: post.starboardMessageId,
      stars: post.stars,
      updatedAt: now,
    };

    await this.database
      .insert(starboardPosts)
      .values({ ...post, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        set: changed,
        target: [starboardPosts.guildId, starboardPosts.sourceMessageId],
      });
  }

  public async setStars(guildId: string, sourceMessageId: string, stars: number): Promise<void> {
    await this.database
      .update(starboardPosts)
      .set({ stars, updatedAt: this.clock() })
      .where(
        and(
          eq(starboardPosts.guildId, guildId),
          eq(starboardPosts.sourceMessageId, sourceMessageId),
        ),
      );
  }

  public async deletePost(guildId: string, sourceMessageId: string): Promise<void> {
    await this.database
      .delete(starboardPosts)
      .where(
        and(
          eq(starboardPosts.guildId, guildId),
          eq(starboardPosts.sourceMessageId, sourceMessageId),
        ),
      );
  }

  /** Forgets a copy someone deleted from the starboard by hand; the next star posts it anew. */
  public async forgetStarboardMessage(guildId: string, starboardMessageId: string): Promise<void> {
    await this.database
      .delete(starboardPosts)
      .where(
        and(
          eq(starboardPosts.guildId, guildId),
          eq(starboardPosts.starboardMessageId, starboardMessageId),
        ),
      );
  }
}
