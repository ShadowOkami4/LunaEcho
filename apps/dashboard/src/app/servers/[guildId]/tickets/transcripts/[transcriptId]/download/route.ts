import { renderTranscriptHtml } from "@lunaecho/modules";

import { getActiveSession } from "@/lib/session";
import { requireWorkspace } from "@/lib/workspace";

export const dynamic = "force-dynamic";

/** The transcript as a standalone HTML file. Only people who manage the server may download it. */
export async function GET(
  _request: Request,
  {
    params,
  }: Readonly<{ params: Promise<{ botId?: string; guildId: string; transcriptId: string }> }>,
): Promise<Response> {
  const { botId, guildId, transcriptId } = await params;

  if ((await getActiveSession()) === undefined) {
    return new Response(null, { status: 401 });
  }

  // Answers 404 unless the user manages the server and the bot (LunaEcho or theirs) is in it.
  const { app, guild } = await requireWorkspace(guildId, botId);
  const id = Number(transcriptId);
  const transcript = Number.isSafeInteger(id)
    ? await app.ticketTranscripts.get(guildId, id)
    : undefined;

  if (transcript === undefined) {
    return new Response(null, { status: 404 });
  }

  return new Response(renderTranscriptHtml(transcript, { guildName: guild.name }), {
    headers: {
      "cache-control": "private, no-store",
      "content-disposition": `attachment; filename="ticket-${transcript.ticketNumber}.html"`,
      "content-security-policy":
        "default-src 'none'; img-src https: http:; style-src 'unsafe-inline'",
      "content-type": "text/html; charset=utf-8",
      "x-content-type-options": "nosniff",
    },
  });
}
