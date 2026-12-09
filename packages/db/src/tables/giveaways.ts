import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

const timestamptz = (name: string) => timestamp(name, { mode: "date", withTimezone: true });

export const giveaways = pgTable(
  "giveaways",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    guildId: text("guild_id").notNull(),
    channelId: text("channel_id").notNull(),
    /** Null until the bot posted the giveaway. */
    messageId: text("message_id"),
    prize: text("prize").notNull(),
    description: text("description").notNull(),
    winnerCount: integer("winner_count").notNull(),
    /** Only members with this role may enter. */
    requiredRoleId: text("required_role_id"),
    hostId: text("host_id").notNull(),
    status: text("status", { enum: ["running", "ended", "cancelled"] }).notNull(),
    winnerIds: text("winner_ids")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    endsAt: timestamptz("ends_at").notNull(),
    createdAt: timestamptz("created_at").notNull(),
    endedAt: timestamptz("ended_at"),
  },
  (table) => [
    index("giveaways_guild_idx").on(table.guildId, table.status),
    index("giveaways_due_idx").on(table.status, table.endsAt),
    check("giveaways_status_check", sql`${table.status} IN ('running', 'ended', 'cancelled')`),
  ],
);

export const giveawayEntries = pgTable(
  "giveaway_entries",
  {
    giveawayId: bigint("giveaway_id", { mode: "number" })
      .notNull()
      .references(() => giveaways.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    enteredAt: timestamptz("entered_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.giveawayId, table.userId] })],
);
