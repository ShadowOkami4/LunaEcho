import { ExpiringCache, type Clock } from "@lunaecho/core";
import { birthdays, birthdaySettings, type LunaDatabase } from "@lunaecho/db";
import { and, asc, count, eq, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";

export type BirthdaySettings = Readonly<{
  /** Where birthdays are announced; null announces nothing. */
  channelId: string | null;
  guildId: string;
  /** The announcement with {user} for the mentions; null uses the default. */
  message: string | null;
  panelChannelId: string | null;
  panelMessageId: string | null;
  /** Given for 24 hours on the birthday; null gives no role. */
  roleId: string | null;
  /** IANA time zone; birthdays start at midnight there. */
  timeZone: string;
}>;

export type Birthday = Readonly<{ day: number; month: number; userId: string }>;

/** Members whose birthday started, with what to do for them. */
export type BirthdayCelebration = Readonly<{
  guildId: string;
  settings: BirthdaySettings;
  userIds: readonly string[];
}>;

export type LocalDate = Readonly<{ day: number; month: number; year: number }>;

export const defaultBirthdayMessage = "Happy birthday, {user}! 🎂";
export const maximumBirthdayMessageLength = 500;
export const birthdayRoleMilliseconds = 24 * 60 * 60 * 1_000;
const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

export class BirthdayInputError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "BirthdayInputError";
  }
}

function defaultsFor(guildId: string): BirthdaySettings {
  return {
    channelId: null,
    guildId,
    message: null,
    panelChannelId: null,
    panelMessageId: null,
    roleId: null,
    timeZone: "UTC",
  };
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** The calendar date in a time zone at a moment. */
export function localDate(timeZone: string, moment: Date): LocalDate {
  const parts = new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "numeric",
    timeZone,
    year: "numeric",
  }).formatToParts(moment);
  const part = (type: string) => Number(parts.find((candidate) => candidate.type === type)?.value);
  return { day: part("day"), month: part("month"), year: part("year") };
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * The stored dates celebrated on a calendar day. Members born on 29 February celebrate on the
 * 28th in years without one.
 */
export function birthdaysOn(date: LocalDate): readonly Readonly<{ day: number; month: number }>[] {
  const today = { day: date.day, month: date.month };
  return date.month === 2 && date.day === 28 && !isLeapYear(date.year)
    ? [today, { day: 29, month: 2 }]
    : [today];
}

/** The announcement for everyone celebrating, with {user} replaced by their mentions. */
export function renderBirthdayMessage(template: string | null, userIds: readonly string[]): string {
  const mentions = userIds.map((userId) => `<@${userId}>`);
  const names =
    mentions.length <= 1
      ? (mentions[0] ?? "")
      : `${mentions.slice(0, -1).join(", ")} and ${mentions.at(-1) ?? ""}`;
  return (template ?? defaultBirthdayMessage).replaceAll("{user}", names);
}

export function validateBirthday(month: number, day: number): void {
  const maximumDay = Number.isInteger(month) ? daysInMonth[month - 1] : undefined;

  if (maximumDay === undefined || !Number.isInteger(day) || day < 1 || day > maximumDay) {
    throw new BirthdayInputError("That date does not exist. Enter a day that fits the month.");
  }
}

/** Birthdays of the birthdays module, and when they are celebrated. */
export class BirthdayService {
  private readonly cache: ExpiringCache<string, BirthdaySettings>;

  public constructor(
    private readonly database: LunaDatabase,
    private readonly clock: Clock = () => new Date(),
  ) {
    this.cache = new ExpiringCache({ clock, maximumEntries: 10_000, ttlMilliseconds: 60_000 });
  }

  public invalidate(guildId: string): void {
    this.cache.delete(guildId);
  }

  public async getSettings(guildId: string): Promise<BirthdaySettings> {
    const cached = this.cache.get(guildId);

    if (cached !== undefined) {
      return cached;
    }

    const [row] = await this.database
      .select()
      .from(birthdaySettings)
      .where(eq(birthdaySettings.guildId, guildId));
    const settings = row === undefined ? defaultsFor(guildId) : toSettings(row);
    this.cache.set(guildId, settings);
    return settings;
  }

  public async saveSettings(
    settings: Omit<BirthdaySettings, "panelMessageId">,
    actorId: string,
  ): Promise<void> {
    const message = settings.message?.trim() ?? "";

    if (message.length > maximumBirthdayMessageLength) {
      throw new BirthdayInputError(
        `Keep the message under ${maximumBirthdayMessageLength} characters.`,
      );
    }

    if (!isValidTimeZone(settings.timeZone)) {
      throw new BirthdayInputError("Choose a time zone from the list.");
    }

    const values = {
      channelId: settings.channelId,
      message: message.length === 0 ? null : message,
      panelChannelId: settings.panelChannelId,
      roleId: settings.roleId,
      timeZone: settings.timeZone,
      updatedAt: this.clock(),
      updatedBy: actorId,
    };

    await this.database
      .insert(birthdaySettings)
      .values({ ...values, guildId: settings.guildId })
      .onConflictDoUpdate({ set: values, target: birthdaySettings.guildId });
    this.cache.delete(settings.guildId);
  }

  public async setPanelMessage(guildId: string, messageId: string | null): Promise<void> {
    await this.database
      .update(birthdaySettings)
      .set({ panelMessageId: messageId })
      .where(eq(birthdaySettings.guildId, guildId));
    this.cache.delete(guildId);
  }

  public async get(guildId: string, userId: string): Promise<Birthday | undefined> {
    const [row] = await this.database
      .select({ day: birthdays.day, month: birthdays.month, userId: birthdays.userId })
      .from(birthdays)
      .where(and(eq(birthdays.guildId, guildId), eq(birthdays.userId, userId)));
    return row;
  }

  /** Saves a member's birthday. A changed date is not celebrated twice in the same year. */
  public async set(guildId: string, userId: string, month: number, day: number): Promise<void> {
    validateBirthday(month, day);
    const now = this.clock();
    await this.database
      .insert(birthdays)
      .values({ day, guildId, month, updatedAt: now, userId })
      .onConflictDoUpdate({
        set: { day, month, updatedAt: now },
        target: [birthdays.guildId, birthdays.userId],
      });
  }

  /**
   * Forgets a birthday. Returns undefined when none was saved, otherwise the birthday role still
   * given for today, which the caller takes away.
   */
  public async remove(
    guildId: string,
    userId: string,
  ): Promise<Readonly<{ grantedRoleId: string | null }> | undefined> {
    const [removed] = await this.database
      .delete(birthdays)
      .where(and(eq(birthdays.guildId, guildId), eq(birthdays.userId, userId)))
      .returning({ grantedRoleId: birthdays.grantedRoleId });
    return removed;
  }

  public async count(guildId: string): Promise<number> {
    const [row] = await this.database
      .select({ value: count() })
      .from(birthdays)
      .where(eq(birthdays.guildId, guildId));
    return row?.value ?? 0;
  }

  /** The next birthdays from today on, in the server's time zone. */
  public async upcoming(guildId: string, limit = 10): Promise<readonly Birthday[]> {
    const settings = await this.getSettings(guildId);
    const today = localDate(settings.timeZone, this.clock());
    const todayKey = today.month * 100 + today.day;
    return this.database
      .select({ day: birthdays.day, month: birthdays.month, userId: birthdays.userId })
      .from(birthdays)
      .where(eq(birthdays.guildId, guildId))
      .orderBy(
        sql`case when ${birthdays.month} * 100 + ${birthdays.day} >= ${todayKey} then 0 else 1 end`,
        asc(birthdays.month),
        asc(birthdays.day),
      )
      .limit(limit);
  }

  /** Servers that announce birthdays or give a role, so the bot can check which it may serve. */
  public async configuredGuildIds(): Promise<readonly string[]> {
    const rows = await this.database
      .select({ guildId: birthdaySettings.guildId })
      .from(birthdaySettings)
      .where(or(isNotNull(birthdaySettings.channelId), isNotNull(birthdaySettings.roleId)));
    return rows.map((row) => row.guildId);
  }

  /**
   * Marks the birthdays that started in each server's time zone as celebrated this year and
   * returns them. Marking and reading is one update, so two bot processes never both announce.
   */
  public async takeDue(guildIds?: readonly string[]): Promise<readonly BirthdayCelebration[]> {
    if (guildIds?.length === 0) {
      return [];
    }

    const configured = await this.database
      .select()
      .from(birthdaySettings)
      .where(
        and(
          or(isNotNull(birthdaySettings.channelId), isNotNull(birthdaySettings.roleId)),
          guildIds === undefined ? undefined : inArray(birthdaySettings.guildId, [...guildIds]),
        ),
      );
    const now = this.clock();
    const celebrations: BirthdayCelebration[] = [];

    for (const row of configured) {
      const settings = toSettings(row);
      const today = localDate(settings.timeZone, now);
      const dates = birthdaysOn(today);
      const celebrated = await this.database
        .update(birthdays)
        .set({
          grantedRoleId: settings.roleId,
          lastCelebratedYear: today.year,
          roleRemoveAt:
            settings.roleId === null ? null : new Date(now.getTime() + birthdayRoleMilliseconds),
        })
        .where(
          and(
            eq(birthdays.guildId, settings.guildId),
            or(
              ...dates.map((date) =>
                and(eq(birthdays.month, date.month), eq(birthdays.day, date.day)),
              ),
            ),
            or(isNull(birthdays.lastCelebratedYear), lt(birthdays.lastCelebratedYear, today.year)),
          ),
        )
        .returning({ userId: birthdays.userId });

      if (celebrated.length > 0) {
        celebrations.push({
          guildId: settings.guildId,
          settings,
          userIds: celebrated.map((celebration) => celebration.userId),
        });
      }
    }

    return celebrations;
  }

  /** Birthday roles whose day is over, cleared so each is taken away once. */
  public takeExpiredRoles(
    limit = 500,
  ): Promise<readonly Readonly<{ guildId: string; roleId: string; userId: string }>[]> {
    return this.database.transaction(async (transaction) => {
      // RETURNING shows values after the update, so the roles are read first and locked.
      const expired = await transaction
        .select({
          guildId: birthdays.guildId,
          roleId: birthdays.grantedRoleId,
          userId: birthdays.userId,
        })
        .from(birthdays)
        .where(and(isNotNull(birthdays.roleRemoveAt), lte(birthdays.roleRemoveAt, this.clock())))
        .limit(limit)
        .for("update", { skipLocked: true });

      for (const row of expired) {
        await transaction
          .update(birthdays)
          .set({ grantedRoleId: null, roleRemoveAt: null })
          .where(and(eq(birthdays.guildId, row.guildId), eq(birthdays.userId, row.userId)));
      }

      return expired.flatMap((row) =>
        row.roleId === null ? [] : [{ ...row, roleId: row.roleId }],
      );
    });
  }
}

function toSettings(row: typeof birthdaySettings.$inferSelect): BirthdaySettings {
  return {
    channelId: row.channelId,
    guildId: row.guildId,
    message: row.message,
    panelChannelId: row.panelChannelId,
    panelMessageId: row.panelMessageId,
    roleId: row.roleId,
    timeZone: row.timeZone,
  };
}
