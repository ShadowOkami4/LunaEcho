import {
  bigint,
  bigserial,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

const timestamptz = (name: string) => timestamp(name, { mode: "date", withTimezone: true });

/** One message of a stored transcript. Attachment links come from Discord and may expire. */
export interface StoredTranscriptMessage {
  attachments: { contentType: string | null; name: string; url: string }[];
  authorId: string;
  authorName: string;
  bot: boolean;
  content: string;
  createdAt: string;
}

/** The full conversation of a closed ticket, kept for the dashboard (Custom and Self-Hosted). */
export const ticketTranscripts = pgTable(
  "ticket_transcripts",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    guildId: text("guild_id").notNull(),
    ticketId: bigint("ticket_id", { mode: "number" }).notNull(),
    ticketNumber: integer("ticket_number").notNull(),
    topic: text("topic").notNull(),
    openerId: text("opener_id").notNull(),
    closedBy: text("closed_by"),
    closeReason: text("close_reason"),
    openedAt: timestamptz("opened_at").notNull(),
    closedAt: timestamptz("closed_at").notNull(),
    messageCount: integer("message_count").notNull(),
    messages: jsonb("messages").$type<StoredTranscriptMessage[]>().notNull(),
    /** Lower-cased topic, names, and message text, for the dashboard's search. */
    searchText: text("search_text").notNull(),
  },
  (table) => [index("ticket_transcripts_guild_closed_idx").on(table.guildId, table.closedAt)],
);
