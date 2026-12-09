import { renderTranscriptHtml } from "@lunaecho/modules";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Icon } from "@/components/icon";
import { workspaceFor } from "@/lib/workspace";

import { buttonClass } from "../../../styles";

export const dynamic = "force-dynamic";

export default async function TranscriptPage({
  params,
}: Readonly<{ params: Promise<{ botId?: string; guildId: string; transcriptId: string }> }>) {
  const { transcriptId } = await params;
  const { app, base, guild, guildId } = await workspaceFor(params);
  const id = Number(transcriptId);
  const transcript = Number.isSafeInteger(id)
    ? await app.ticketTranscripts.get(guildId, id)
    : undefined;

  if (transcript === undefined) {
    notFound();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={`${base}/tickets`} className={buttonClass("text")}>
          <Icon name="arrowBack" className="-ml-1 size-[18px]" />
          Tickets
        </Link>
        <a
          href={`${base}/tickets/transcripts/${transcript.id}/download`}
          className={buttonClass("neutral")}
        >
          Download HTML
        </a>
      </div>
      {/* The transcript is a separate document: sandboxed, so nothing in it can run or navigate. */}
      <iframe
        title={`Ticket #${transcript.ticketNumber}`}
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        srcDoc={renderTranscriptHtml(transcript, { guildName: guild.name })}
        className="h-[75vh] w-full rounded-m3-lg border border-white/8 bg-[#120e2b]"
      />
    </div>
  );
}
