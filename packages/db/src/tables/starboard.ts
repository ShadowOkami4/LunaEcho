import { sql } from "drizzle-orm";
import { boolean, index, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

const timestamptz = (name: string) => timestamp(name, { mode: "date", withTimezone: true });

/** Where and when popular messages are reposted. No channel means the starboard is off. */
export const starboardSettings = pgTable("starboard_settings", {
  guildId: text("guild_id").primaryKey(),
  channelId: text("channel_id"),
  /** A Unicode emoji, or the id of a custom emoji. */
  emoji: text("emoji").notNull(),
  threshold: integer("threshold").notNull(),
  /** Whether authors may star their own messages. */
  selfStar: boolean("self_star").notNull(),
  ignoredChannelIds: text("ignored_channel_ids")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  updatedBy: text("updated_by").notNull(),
  updatedAt: timestamptz("updated_at").notNull(),
});

/** One reposted message and its copy on the starboard. */
export const starboardPosts = pgTable(
  "starboard_posts",
  {
    guildId: text("guild_id").notNull(),
    sourceMessageId: text("source_message_id").notNull(),
    sourceChannelId: text("source_channel_id").notNull(),
    starboardChannelId: text("starboard_channel_id").notNull(),
    starboardMessageId: text("starboard_message_id").notNull(),
    authorId: text("author_id").notNull(),
    stars: integer("stars").notNull(),
    createdAt: timestamptz("created_at").notNull(),
    updatedAt: timestamptz("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.guildId, table.sourceMessageId] }),
    index("starboard_posts_guild_stars_idx").on(table.guildId, table.stars),
  ],
);
