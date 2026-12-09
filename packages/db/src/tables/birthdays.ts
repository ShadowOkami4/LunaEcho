import {
  index,
  pgTable,
  primaryKey,
  smallint,
  integer,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

const timestamptz = (name: string) => timestamp(name, { mode: "date", withTimezone: true });

/** Where birthdays are announced, the role for the day, and the server's time zone. */
export const birthdaySettings = pgTable("birthday_settings", {
  guildId: text("guild_id").primaryKey(),
  /** Announcements go here; null announces nothing. */
  channelId: text("channel_id"),
  /** Given for 24 hours on the birthday; null gives no role. */
  roleId: text("role_id"),
  /** The announcement, with {user} for the mentions; null uses the default. */
  message: text("message"),
  /** IANA time zone, such as Europe/Berlin; birthdays start at midnight there. */
  timeZone: text("time_zone").notNull(),
  panelChannelId: text("panel_channel_id"),
  panelMessageId: text("panel_message_id"),
  updatedBy: text("updated_by").notNull(),
  updatedAt: timestamptz("updated_at").notNull(),
});

/** One member's birthday in one server. Only day and month are kept, never the year of birth. */
export const birthdays = pgTable(
  "birthdays",
  {
    guildId: text("guild_id").notNull(),
    userId: text("user_id").notNull(),
    month: smallint("month").notNull(),
    day: smallint("day").notNull(),
    /** The year of the last celebration, so a birthday is announced once per year. */
    lastCelebratedYear: integer("last_celebrated_year"),
    /** The birthday role given, and when it is taken away again. */
    grantedRoleId: text("granted_role_id"),
    roleRemoveAt: timestamptz("role_remove_at"),
    updatedAt: timestamptz("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.guildId, table.userId] }),
    index("birthdays_guild_date_idx").on(table.guildId, table.month, table.day),
    index("birthdays_role_remove_idx").on(table.roleRemoveAt),
  ],
);
