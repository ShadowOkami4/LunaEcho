import { ticketTranscripts, type LunaDatabase, type StoredTranscriptMessage } from "@lunaecho/db";
import { and, count, desc, eq, ilike, inArray, sql } from "drizzle-orm";

export type TranscriptMessage = Readonly<{
  attachments: readonly Readonly<{ contentType: string | null; name: string; url: string }>[];
  authorId: string;
  authorName: string;
  bot: boolean;
  content: string;
  createdAt: Date;
}>;

export type TicketTranscriptInput = Readonly<{
  closeReason: string | null;
  closedAt: Date;
  closedBy: string | null;
  guildId: string;
  messages: readonly TranscriptMessage[];
  openedAt: Date;
  openerId: string;
  ticketId: number;
  ticketNumber: number;
  topic: string;
}>;

export type TicketTranscriptSummary = Readonly<{
  closeReason: string | null;
  closedAt: Date;
  closedBy: string | null;
  id: number;
  messageCount: number;
  openedAt: Date;
  openerId: string;
  ticketNumber: number;
  topic: string;
}>;

export type TicketTranscript = TicketTranscriptSummary &
  Readonly<{ guildId: string; messages: readonly TranscriptMessage[] }>;

/** Longer messages are cut, so one ticket cannot fill the storage budget on its own. */
export const maximumTranscriptMessageLength = 4_000;
export const transcriptPageSize = 25;

/** Characters that mean something in a LIKE pattern are matched literally. */
function likePattern(query: string): string {
  return `%${query.toLowerCase().replace(/[\\%_]/gu, (character) => `\\${character}`)}%`;
}

function toSummary(row: typeof ticketTranscripts.$inferSelect): TicketTranscriptSummary {
  return {
    closeReason: row.closeReason,
    closedAt: row.closedAt,
    closedBy: row.closedBy,
    id: row.id,
    messageCount: row.messageCount,
    openedAt: row.openedAt,
    openerId: row.openerId,
    ticketNumber: row.ticketNumber,
    topic: row.topic,
  };
}

/** Full transcripts of closed tickets, kept up to the plan's limit per server. */
export class TicketTranscriptService {
  public constructor(private readonly database: LunaDatabase) {}

  /**
   * Stores a transcript and deletes the oldest ones beyond `limit`. A limit of 0 stores nothing;
   * null means no limit. Returns whether it was stored.
   */
  public async save(input: TicketTranscriptInput, limit: number | null): Promise<boolean> {
    if (limit !== null && limit <= 0) {
      return false;
    }

    const messages: StoredTranscriptMessage[] = input.messages.map((message) => ({
      attachments: message.attachments.map((attachment) => ({ ...attachment })),
      authorId: message.authorId,
      authorName: message.authorName,
      bot: message.bot,
      content: message.content.slice(0, maximumTranscriptMessageLength),
      createdAt: message.createdAt.toISOString(),
    }));
    const searchText = [
      input.topic,
      input.closeReason ?? "",
      ...messages.map((message) => `${message.authorName} ${message.content}`),
    ]
      .join("\n")
      .toLowerCase();

    await this.database.transaction(async (transaction) => {
      await transaction.insert(ticketTranscripts).values({
        closeReason: input.closeReason,
        closedAt: input.closedAt,
        closedBy: input.closedBy,
        guildId: input.guildId,
        messageCount: messages.length,
        messages,
        openedAt: input.openedAt,
        openerId: input.openerId,
        searchText,
        ticketId: input.ticketId,
        ticketNumber: input.ticketNumber,
        topic: input.topic,
      });

      if (limit !== null) {
        const overflow = await transaction
          .select({ id: ticketTranscripts.id })
          .from(ticketTranscripts)
          .where(eq(ticketTranscripts.guildId, input.guildId))
          .orderBy(desc(ticketTranscripts.closedAt), desc(ticketTranscripts.id))
          .offset(limit);

        if (overflow.length > 0) {
          await transaction.delete(ticketTranscripts).where(
            inArray(
              ticketTranscripts.id,
              overflow.map((row) => row.id),
            ),
          );
        }
      }
    });

    return true;
  }

  /** Newest first; `query` searches the topic, names, and every message. */
  public async list(
    guildId: string,
    options: Readonly<{ page?: number; query?: string }> = {},
  ): Promise<Readonly<{ total: number; transcripts: readonly TicketTranscriptSummary[] }>> {
    const query = options.query?.trim() ?? "";
    const where =
      query.length === 0
        ? eq(ticketTranscripts.guildId, guildId)
        : and(
            eq(ticketTranscripts.guildId, guildId),
            ilike(ticketTranscripts.searchText, likePattern(query)),
          );
    const page = Math.max(0, Math.floor(options.page ?? 0));
    const [rows, [total]] = await Promise.all([
      this.database
        .select()
        .from(ticketTranscripts)
        .where(where)
        .orderBy(desc(ticketTranscripts.closedAt), desc(ticketTranscripts.id))
        .limit(transcriptPageSize)
        .offset(page * transcriptPageSize),
      this.database.select({ value: count() }).from(ticketTranscripts).where(where),
    ]);

    return { total: total?.value ?? 0, transcripts: rows.map(toSummary) };
  }

  public async get(guildId: string, id: number): Promise<TicketTranscript | undefined> {
    const [row] = await this.database
      .select()
      .from(ticketTranscripts)
      .where(and(eq(ticketTranscripts.guildId, guildId), eq(ticketTranscripts.id, id)));

    return row === undefined
      ? undefined
      : {
          ...toSummary(row),
          guildId: row.guildId,
          messages: row.messages.map((message) => ({
            ...message,
            createdAt: new Date(message.createdAt),
          })),
        };
  }

  public async countStored(guildId: string): Promise<number> {
    const [row] = await this.database
      .select({ value: sql<number>`count(*)::int` })
      .from(ticketTranscripts)
      .where(eq(ticketTranscripts.guildId, guildId));
    return row?.value ?? 0;
  }
}

const htmlEscapes: Readonly<Record<string, string>> = {
  '"': "&quot;",
  "&": "&amp;",
  "'": "&#39;",
  "<": "&lt;",
  ">": "&gt;",
};

function escapeHtml(text: string): string {
  return text.replace(/["&'<>]/gu, (character) => htmlEscapes[character] ?? character);
}

/** Only web links are turned into links; anything else stays plain text. */
function safeUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A self-contained HTML page of the conversation, for viewing in the dashboard and for
 * downloading. Everything from Discord is escaped and the page runs no scripts.
 */
export function renderTranscriptHtml(
  transcript: TicketTranscript,
  names: Readonly<{ guildName: string }>,
): string {
  const title = `Ticket #${transcript.ticketNumber} · ${names.guildName}`;
  const messages = transcript.messages
    .map((message) => {
      const attachments = message.attachments
        .map((attachment) => {
          const url = safeUrl(attachment.url);
          const name = escapeHtml(attachment.name);

          if (url === undefined) {
            return `<li>${name}</li>`;
          }

          const link = escapeHtml(url);
          return attachment.contentType?.startsWith("image/") === true
            ? `<li><a href="${link}" rel="noreferrer" target="_blank"><img src="${link}" alt="${name}" loading="lazy"></a></li>`
            : `<li><a href="${link}" rel="noreferrer" target="_blank">${name}</a></li>`;
        })
        .join("");

      return `<article class="message${message.bot ? " bot" : ""}">
  <header><strong>${escapeHtml(message.authorName)}</strong>${message.bot ? ' <span class="tag">BOT</span>' : ""} <time datetime="${message.createdAt.toISOString()}">${escapeHtml(message.createdAt.toISOString().replace("T", " ").slice(0, 16))} UTC</time></header>
  ${message.content.length === 0 ? "" : `<p>${escapeHtml(message.content)}</p>`}
  ${attachments.length === 0 ? "" : `<ul class="files">${attachments}</ul>`}
</article>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: http:; style-src 'unsafe-inline'">
<title>${escapeHtml(title)}</title>
<style>
  body { margin: 0; padding: 24px; background: #120e2b; color: #ece8ff; font: 15px/1.5 system-ui, sans-serif; }
  h1 { margin: 0 0 4px; font-size: 20px; }
  .meta { margin: 0 0 20px; color: #a9a3c9; font-size: 13px; }
  .message { padding: 10px 14px; border-radius: 12px; margin-bottom: 8px; background: rgba(255,255,255,.04); }
  .message.bot { background: rgba(185,162,255,.08); }
  header { font-size: 13px; color: #a9a3c9; }
  header strong { color: #ece8ff; font-size: 15px; margin-right: 6px; }
  .tag { font-size: 10px; padding: 1px 5px; border-radius: 4px; background: #8b6cf0; color: #fff; }
  p { margin: 4px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .files { list-style: none; padding: 0; margin: 6px 0 0; display: flex; flex-wrap: wrap; gap: 8px; }
  .files img { max-width: 320px; max-height: 240px; border-radius: 8px; display: block; }
  a { color: #86d0ff; }
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
<p class="meta">${escapeHtml(transcript.topic)} · ${transcript.messageCount} messages · opened ${escapeHtml(transcript.openedAt.toISOString().slice(0, 10))}, closed ${escapeHtml(transcript.closedAt.toISOString().slice(0, 10))}${transcript.closeReason === null ? "" : ` · reason: ${escapeHtml(transcript.closeReason)}`}</p>
${messages}
</body>
</html>
`;
}
