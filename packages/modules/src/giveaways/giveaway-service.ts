import { randomInt } from "node:crypto";

import type { Clock } from "@lunaecho/core";
import { giveawayEntries, giveaways, type LunaDatabase } from "@lunaecho/db";
import { and, asc, count, desc, eq, lte, sql } from "drizzle-orm";

export type GiveawayStatus = "cancelled" | "ended" | "running";

export type Giveaway = Readonly<{
  channelId: string;
  createdAt: Date;
  description: string;
  endedAt: Date | null;
  endsAt: Date;
  guildId: string;
  hostId: string;
  id: number;
  messageId: string | null;
  prize: string;
  requiredRoleId: string | null;
  status: GiveawayStatus;
  winnerCount: number;
  winnerIds: readonly string[];
}>;

export type GiveawayInput = Readonly<{
  channelId: string;
  description: string;
  durationMinutes: number;
  guildId: string;
  hostId: string;
  prize: string;
  requiredRoleId: string | null;
  winnerCount: number;
}>;

export type EnterResult = "closed" | "entered" | "left" | "missing";

export const maximumGiveawayWinners = 20;
export const maximumRunningGiveaways = 25;
export const maximumGiveawayPrizeLength = 200;
export const maximumGiveawayDescriptionLength = 1_000;
export const minimumGiveawayMinutes = 1;
export const maximumGiveawayMinutes = 30 * 24 * 60;

export class GiveawayInputError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "GiveawayInputError";
  }
}

function toGiveaway(row: typeof giveaways.$inferSelect): Giveaway {
  return { ...row, winnerIds: row.winnerIds };
}

/**
 * Picks up to `count` different winners uniformly at random. Uses the crypto generator, since a
 * predictable draw could be gamed.
 */
export function drawWinners(
  candidates: readonly string[],
  winnerCount: number,
  random: (maximum: number) => number = randomInt,
): string[] {
  const pool = [...new Set(candidates)];
  const winners: string[] = [];

  while (winners.length < winnerCount && pool.length > 0) {
    const [winner] = pool.splice(random(pool.length), 1);

    if (winner !== undefined) {
      winners.push(winner);
    }
  }

  return winners;
}

export class GiveawayService {
  public constructor(
    private readonly database: LunaDatabase,
    private readonly clock: Clock = () => new Date(),
    private readonly random: (maximum: number) => number = randomInt,
  ) {}

  public async create(input: GiveawayInput): Promise<Giveaway> {
    const prize = input.prize.trim();
    const description = input.description.trim();

    if (prize.length === 0 || prize.length > maximumGiveawayPrizeLength) {
      throw new GiveawayInputError(
        `Name a prize of at most ${maximumGiveawayPrizeLength} characters.`,
      );
    }

    if (description.length > maximumGiveawayDescriptionLength) {
      throw new GiveawayInputError(
        `Keep the description under ${maximumGiveawayDescriptionLength} characters.`,
      );
    }

    if (
      !Number.isInteger(input.winnerCount) ||
      input.winnerCount < 1 ||
      input.winnerCount > maximumGiveawayWinners
    ) {
      throw new GiveawayInputError(`Choose between 1 and ${maximumGiveawayWinners} winners.`);
    }

    if (
      !Number.isInteger(input.durationMinutes) ||
      input.durationMinutes < minimumGiveawayMinutes ||
      input.durationMinutes > maximumGiveawayMinutes
    ) {
      throw new GiveawayInputError("A giveaway runs between one minute and 30 days.");
    }

    return this.database.transaction(async (transaction) => {
      // Serializes creation per server, so the running limit holds under concurrent requests.
      await transaction.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`giveaways:${input.guildId}`}))`,
      );
      const [running] = await transaction
        .select({ value: count() })
        .from(giveaways)
        .where(and(eq(giveaways.guildId, input.guildId), eq(giveaways.status, "running")));

      if ((running?.value ?? 0) >= maximumRunningGiveaways) {
        throw new GiveawayInputError(
          `A server can run at most ${maximumRunningGiveaways} giveaways at once.`,
        );
      }

      const now = this.clock();
      const [row] = await transaction
        .insert(giveaways)
        .values({
          channelId: input.channelId,
          createdAt: now,
          description,
          endsAt: new Date(now.getTime() + input.durationMinutes * 60_000),
          guildId: input.guildId,
          hostId: input.hostId,
          prize,
          requiredRoleId: input.requiredRoleId,
          status: "running",
          winnerCount: input.winnerCount,
        })
        .returning();

      if (row === undefined) {
        throw new Error("Creating the giveaway returned no row");
      }

      return toGiveaway(row);
    });
  }

  public async get(guildId: string, id: number): Promise<Giveaway | undefined> {
    const [row] = await this.database
      .select()
      .from(giveaways)
      .where(and(eq(giveaways.guildId, guildId), eq(giveaways.id, id)));
    return row === undefined ? undefined : toGiveaway(row);
  }

  /** Running giveaways first (ending soonest), then the 25 most recent finished ones. */
  public async list(guildId: string): Promise<readonly Giveaway[]> {
    const [running, finished] = await Promise.all([
      this.database
        .select()
        .from(giveaways)
        .where(and(eq(giveaways.guildId, guildId), eq(giveaways.status, "running")))
        .orderBy(asc(giveaways.endsAt)),
      this.database
        .select()
        .from(giveaways)
        .where(and(eq(giveaways.guildId, guildId), sql`${giveaways.status} <> 'running'`))
        .orderBy(desc(giveaways.endedAt))
        .limit(25),
    ]);
    return [...running, ...finished].map(toGiveaway);
  }

  public async setMessage(id: number, messageId: string): Promise<void> {
    await this.database.update(giveaways).set({ messageId }).where(eq(giveaways.id, id));
  }

  /** Clicking the button again leaves the giveaway, so a misclick can be undone. */
  public async toggleEntry(guildId: string, id: number, userId: string): Promise<EnterResult> {
    const giveaway = await this.get(guildId, id);

    if (giveaway === undefined) {
      return "missing";
    }

    if (giveaway.status !== "running" || giveaway.endsAt <= this.clock()) {
      return "closed";
    }

    const inserted = await this.database
      .insert(giveawayEntries)
      .values({ enteredAt: this.clock(), giveawayId: id, userId })
      .onConflictDoNothing()
      .returning({ userId: giveawayEntries.userId });

    if (inserted.length > 0) {
      return "entered";
    }

    await this.database
      .delete(giveawayEntries)
      .where(and(eq(giveawayEntries.giveawayId, id), eq(giveawayEntries.userId, userId)));
    return "left";
  }

  public async countEntries(id: number): Promise<number> {
    const [row] = await this.database
      .select({ value: count() })
      .from(giveawayEntries)
      .where(eq(giveawayEntries.giveawayId, id));
    return row?.value ?? 0;
  }

  /** Running giveaways whose time is up, so the bot can end them. */
  public async listDue(limit = 50): Promise<readonly Giveaway[]> {
    const rows = await this.database
      .select()
      .from(giveaways)
      .where(and(eq(giveaways.status, "running"), lte(giveaways.endsAt, this.clock())))
      .orderBy(asc(giveaways.endsAt))
      .limit(limit);
    return rows.map(toGiveaway);
  }

  /**
   * Ends a running giveaway and draws its winners. `eligible` filters entrants who still qualify,
   * for example members who left the server. Returns undefined when it was not running, so two
   * callers never both announce winners.
   */
  public async end(
    guildId: string,
    id: number,
    eligible: (userIds: readonly string[]) => Promise<readonly string[]> = (userIds) =>
      Promise.resolve(userIds),
  ): Promise<Giveaway | undefined> {
    const giveaway = await this.get(guildId, id);

    if (giveaway?.status !== "running") {
      return undefined;
    }

    const winnerIds = drawWinners(
      await eligible(await this.entrantIds(id)),
      giveaway.winnerCount,
      this.random,
    );
    const [row] = await this.database
      .update(giveaways)
      .set({ endedAt: this.clock(), status: "ended", winnerIds })
      .where(and(eq(giveaways.id, id), eq(giveaways.status, "running")))
      .returning();
    return row === undefined ? undefined : toGiveaway(row);
  }

  /** Draws new winners for an ended giveaway, never picking anyone who already won it. */
  public async reroll(
    guildId: string,
    id: number,
    eligible: (userIds: readonly string[]) => Promise<readonly string[]> = (userIds) =>
      Promise.resolve(userIds),
  ): Promise<Giveaway | undefined> {
    const giveaway = await this.get(guildId, id);

    if (giveaway?.status !== "ended") {
      return undefined;
    }

    const previous = new Set(giveaway.winnerIds);
    const candidates = (await eligible(await this.entrantIds(id))).filter(
      (userId) => !previous.has(userId),
    );
    const winnerIds = drawWinners(candidates, giveaway.winnerCount, this.random);
    const [row] = await this.database
      .update(giveaways)
      .set({ winnerIds: [...giveaway.winnerIds, ...winnerIds] })
      .where(eq(giveaways.id, id))
      .returning();
    return row === undefined ? undefined : { ...toGiveaway(row), winnerIds };
  }

  public async cancel(guildId: string, id: number): Promise<Giveaway | undefined> {
    const [row] = await this.database
      .update(giveaways)
      .set({ endedAt: this.clock(), status: "cancelled" })
      .where(
        and(eq(giveaways.guildId, guildId), eq(giveaways.id, id), eq(giveaways.status, "running")),
      )
      .returning();
    return row === undefined ? undefined : toGiveaway(row);
  }

  private async entrantIds(id: number): Promise<string[]> {
    const rows = await this.database
      .select({ userId: giveawayEntries.userId })
      .from(giveawayEntries)
      .where(eq(giveawayEntries.giveawayId, id));
    return rows.map((row) => row.userId);
  }
}
