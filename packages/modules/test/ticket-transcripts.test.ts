import type { DatabaseConnection } from "@lunaecho/db";
import { createTestDatabase, resetTestDatabase } from "@lunaecho/db/testing";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import {
  maximumTranscriptMessageLength,
  renderTranscriptHtml,
  TicketTranscriptService,
  type TicketTranscriptInput,
} from "../src/index.js";

function input(ticketNumber: number, overrides: Partial<TicketTranscriptInput> = {}) {
  return {
    closeReason: null,
    closedAt: new Date(Date.UTC(2026, 0, 1, 0, ticketNumber)),
    closedBy: "staff",
    guildId: "guild-1",
    messages: [
      {
        attachments: [],
        authorId: "member",
        authorName: "member",
        bot: false,
        content: `Help with ticket ${ticketNumber}`,
        createdAt: new Date(Date.UTC(2026, 0, 1)),
      },
    ],
    openedAt: new Date(Date.UTC(2026, 0, 1)),
    openerId: "member",
    ticketId: ticketNumber,
    ticketNumber,
    topic: `Topic ${ticketNumber}`,
    ...overrides,
  } satisfies TicketTranscriptInput;
}

describe("TicketTranscriptService", () => {
  let connection: DatabaseConnection;
  let service: TicketTranscriptService;

  beforeAll(async () => {
    connection = await createTestDatabase();
    service = new TicketTranscriptService(connection.db);
  });

  afterEach(async () => {
    await resetTestDatabase(connection.db);
  });

  afterAll(async () => {
    await connection.close();
  });

  it("stores nothing when the plan keeps no transcripts", async () => {
    await expect(service.save(input(1), 0)).resolves.toBe(false);
    await expect(service.countStored("guild-1")).resolves.toBe(0);
  });

  it("keeps the newest transcripts up to the limit", async () => {
    for (const number of [1, 2, 3, 4]) {
      await service.save(input(number), 3);
    }

    const { total, transcripts } = await service.list("guild-1");
    expect(total).toBe(3);
    expect(transcripts.map((transcript) => transcript.ticketNumber)).toEqual([4, 3, 2]);
  });

  it("keeps every transcript without a limit", async () => {
    for (const number of [1, 2, 3]) {
      await service.save(input(number), null);
    }

    await expect(service.countStored("guild-1")).resolves.toBe(3);
  });

  it("searches messages case-insensitively and treats LIKE characters literally", async () => {
    await service.save(input(1), null);
    await service.save(
      input(2, {
        messages: [
          {
            attachments: [],
            authorId: "member",
            authorName: "member",
            bot: false,
            content: "Refund for 100% of ORDER_42",
            createdAt: new Date(),
          },
        ],
      }),
      null,
    );

    const found = await service.list("guild-1", { query: "order_42" });
    expect(found.transcripts.map((transcript) => transcript.ticketNumber)).toEqual([2]);
    await expect(service.list("guild-1", { query: "100%" })).resolves.toMatchObject({ total: 1 });
    await expect(service.list("guild-1", { query: "%" })).resolves.toMatchObject({ total: 1 });
    await expect(service.list("guild-2", { query: "order" })).resolves.toMatchObject({ total: 0 });
  });

  it("cuts very long messages and reads a transcript back only in its own server", async () => {
    await service.save(
      input(1, {
        messages: [
          {
            attachments: [
              { contentType: "image/png", name: "a.png", url: "https://cdn.test/a.png" },
            ],
            authorId: "member",
            authorName: "member",
            bot: false,
            content: "x".repeat(maximumTranscriptMessageLength + 10),
            createdAt: new Date(Date.UTC(2026, 0, 1)),
          },
        ],
      }),
      null,
    );
    const [summary] = (await service.list("guild-1")).transcripts;
    const transcript = await service.get("guild-1", summary?.id ?? 0);

    expect(transcript?.messages[0]?.content).toHaveLength(maximumTranscriptMessageLength);
    expect(transcript?.messages[0]?.createdAt).toEqual(new Date(Date.UTC(2026, 0, 1)));
    await expect(service.get("guild-2", summary?.id ?? 0)).resolves.toBeUndefined();
  });
});

describe("renderTranscriptHtml", () => {
  it("escapes everything from Discord and links only web addresses", () => {
    const html = renderTranscriptHtml(
      {
        ...input(7),
        closeReason: "<b>done</b>",
        id: 1,
        messageCount: 1,
        messages: [
          {
            attachments: [
              { contentType: "image/png", name: '"><script>', url: "https://cdn.test/a.png" },
              { contentType: null, name: "evil", url: "javascript:alert(1)" },
            ],
            authorId: "x",
            authorName: "<img src=x onerror=alert(1)>",
            bot: true,
            content: "<script>alert('hi')</script>",
            createdAt: new Date(Date.UTC(2026, 0, 1)),
          },
        ],
      },
      { guildName: "Luna & Friends" },
    );

    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("&lt;script&gt;alert(&#39;hi&#39;)&lt;/script&gt;");
    expect(html).toContain("Luna &amp; Friends");
    expect(html).toContain('<img src="https://cdn.test/a.png"');
    expect(html).toContain("default-src 'none'");
  });
});
