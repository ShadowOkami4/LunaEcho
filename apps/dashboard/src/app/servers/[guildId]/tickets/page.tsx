import {
  maximumOpenTicketsPerMemberLimit,
  maximumTicketStaffRoles,
  transcriptPageSize,
} from "@lunaecho/modules";
import Link from "next/link";

import { channelTypes } from "@/lib/discord";
import { workspaceFor } from "@/lib/workspace";

import { buttonClass } from "../styles";
import {
  Button,
  Card,
  Field,
  HiddenGuild,
  inputClass,
  ListItem,
  MultiPicker,
  Notice,
  Picker,
  textAreaClass,
} from "../ui";
import { postTicketPanel, saveTicketSettings } from "./actions";

export const dynamic = "force-dynamic";

export default async function TicketsPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ botId?: string; guildId: string }>;
  searchParams: Promise<{ notice?: string; page?: string; q?: string }>;
}>) {
  const { app, base, discord, guildId, scope } = await workspaceFor(params);
  const { notice, page: pageParameter, q } = await searchParams;
  const query = (q ?? "").slice(0, 100);
  const page = Math.max(0, Math.floor(Number(pageParameter) || 0));
  app.tickets.invalidate(guildId);
  const [settings, open, channels, roles, transcriptLimit, transcripts] = await Promise.all([
    app.tickets.getSettings(guildId),
    app.tickets.countOpen(guildId),
    discord.channels(),
    discord.roles(),
    app.entitlements.getQuota(guildId, "stored-ticket-transcripts-per-guild"),
    app.ticketTranscripts.list(guildId, { page, query }),
  ]);
  const pages = Math.max(1, Math.ceil(transcripts.total / transcriptPageSize));
  const pageHref = (target: number) =>
    `${base}/tickets?${new URLSearchParams({ ...(query === "" ? {} : { q: query }), page: String(target) }).toString()}`;
  const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
  const textChannels = channels.filter((channel) => channel.type === channelTypes.text);

  return (
    <div className="flex flex-col gap-4">
      <Notice code={notice} />
      <Card
        icon="tune"
        title="Ticket setup"
        description={`Members open a private thread with your team by pressing a button. ${open} tickets are open right now.`}
      >
        <form action={saveTicketSettings} className="grid gap-3 sm:grid-cols-2">
          <HiddenGuild scope={scope} />
          <Field
            label="Ticket channel"
            hint="The panel is posted here, and tickets open as private threads below it."
          >
            <Picker
              name="panelChannelId"
              defaultValue={settings.panelChannelId}
              none="Tickets off"
              options={textChannels}
              prefix="#"
            />
          </Field>
          <Field
            label="Transcript channel"
            hint="Closed tickets are also posted here as a text file."
          >
            <Picker
              name="transcriptChannelId"
              defaultValue={settings.transcriptChannelId}
              none="No transcripts"
              options={textChannels}
              prefix="#"
            />
          </Field>
          <Field
            label="Team roles"
            hint={`Mentioned in new tickets and allowed to claim them (up to ${maximumTicketStaffRoles}). Members with Manage Threads always can.`}
          >
            <MultiPicker
              name="staffRoleIds"
              defaultValue={settings.staffRoleIds}
              options={roles}
              prefix="@"
            />
          </Field>
          <Field label="Open tickets per member">
            <input
              name="maximumOpenPerMember"
              type="number"
              min={1}
              max={maximumOpenTicketsPerMemberLimit}
              defaultValue={settings.maximumOpenPerMember}
              className={inputClass}
            />
          </Field>
          <Field label="Panel title">
            <input
              name="panelTitle"
              maxLength={100}
              defaultValue={settings.panelTitle ?? ""}
              placeholder="Support"
              className={inputClass}
            />
          </Field>
          <Field label="Panel text" wide>
            <textarea
              name="panelText"
              maxLength={1500}
              defaultValue={settings.panelText ?? ""}
              placeholder="Need help from the team? Open a ticket and describe your request."
              className={textAreaClass}
            />
          </Field>
          <div className="sm:col-span-2">
            <Button>Save</Button>
          </div>
        </form>
      </Card>

      <Card
        icon="send"
        title="Post the ticket panel"
        description="LunaEcho needs Create Private Threads, Send Messages in Threads, and Manage Threads in the ticket channel. Posting again replaces the old panel."
      >
        <form action={postTicketPanel}>
          <HiddenGuild scope={scope} />
          <Button tone="neutral" icon="send">
            Post panel
          </Button>
        </form>
      </Card>

      <Card
        icon="history"
        title="Saved transcripts"
        description={
          transcriptLimit === 0
            ? "Saving full transcripts to read and search here is part of Custom. On this plan, closed tickets are still posted to the transcript channel as a text file."
            : `Every closed ticket is saved in full, so your team can search and reread it here${transcriptLimit === null ? "" : `; the newest ${transcriptLimit.toLocaleString("en")} are kept`}. Image links come from Discord and may stop loading after a while.`
        }
      >
        {transcriptLimit !== 0 && (
          <div className="flex flex-col gap-3">
            <form method="get" className="flex gap-2">
              <input
                type="search"
                name="q"
                defaultValue={query}
                maxLength={100}
                placeholder="Search topics, names, and messages"
                aria-label="Search transcripts"
                className={`${inputClass} min-w-0 flex-1`}
              />
              <button type="submit" className={buttonClass("neutral")}>
                Search
              </button>
            </form>
            {transcripts.transcripts.length === 0 ? (
              <p className="text-sm text-muted">
                {query === ""
                  ? "No ticket has been closed since saving started."
                  : "Nothing matches that search."}
              </p>
            ) : (
              <ul className="divide-y divide-white/6">
                {transcripts.transcripts.map((transcript) => (
                  <ListItem
                    key={transcript.id}
                    icon="forum"
                    title={`#${transcript.ticketNumber} · ${transcript.topic}`}
                    supporting={`Closed ${dateFormat.format(transcript.closedAt)} · ${transcript.messageCount} messages`}
                  >
                    <Link
                      href={`${base}/tickets/transcripts/${transcript.id}`}
                      className={buttonClass("text")}
                    >
                      Read
                    </Link>
                  </ListItem>
                ))}
              </ul>
            )}
            {pages > 1 && (
              <nav className="flex items-center justify-between text-sm text-muted">
                {page > 0 ? (
                  <Link href={pageHref(page - 1)} className={buttonClass("text")}>
                    Newer
                  </Link>
                ) : (
                  <span />
                )}
                <span>
                  Page {page + 1} of {pages}
                </span>
                {page + 1 < pages ? (
                  <Link href={pageHref(page + 1)} className={buttonClass("text")}>
                    Older
                  </Link>
                ) : (
                  <span />
                )}
              </nav>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
