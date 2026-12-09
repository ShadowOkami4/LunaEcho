import { defaultBirthdayMessage, maximumBirthdayMessageLength } from "@lunaecho/modules";

import { channelTypes } from "@/lib/discord";
import { workspaceFor } from "@/lib/workspace";

import { inputClass, textAreaClass } from "../styles";
import { Button, Card, Field, HiddenGuild, ListItem, Notice, Picker } from "../ui";
import { postBirthdayPanel, saveBirthdaySettings } from "./actions";

export const dynamic = "force-dynamic";

const monthNames = new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" });

function formatDate(month: number, day: number): string {
  return `${day} ${monthNames.format(new Date(Date.UTC(2000, month - 1, 1)))}`;
}

export default async function BirthdaysPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ botId?: string; guildId: string }>;
  searchParams: Promise<{ notice?: string }>;
}>) {
  const { app, discord, guildId, scope } = await workspaceFor(params);
  app.birthdays.invalidate(guildId);
  const [settings, saved, upcoming, channels, roles] = await Promise.all([
    app.birthdays.getSettings(guildId),
    app.birthdays.count(guildId),
    app.birthdays.upcoming(guildId, 50),
    discord.channels(),
    discord.roles(),
  ]);
  const textChannels = channels.filter((channel) => channel.type === channelTypes.text);
  const timeZones = Intl.supportedValuesOf("timeZone");
  // Group by date and show only how many members share it, so nobody's birthday is exposed.
  const dates = [
    ...upcoming
      .reduce((groups, birthday) => {
        const key = formatDate(birthday.month, birthday.day);
        return groups.set(key, (groups.get(key) ?? 0) + 1);
      }, new Map<string, number>())
      .entries(),
  ].slice(0, 8);

  return (
    <div className="flex flex-col gap-4">
      <Notice code={(await searchParams).notice} />
      <Card
        icon="cake"
        title="Birthdays"
        description={`Members save their birthday with a button. When it starts in your server's time zone, LunaEcho announces it and can give a role for 24 hours. ${saved} birthdays are saved.`}
      >
        <form action={saveBirthdaySettings} className="grid gap-3 sm:grid-cols-2">
          <HiddenGuild scope={scope} />
          <Field label="Announcement channel" hint="Without a channel nothing is announced.">
            <Picker
              name="channelId"
              defaultValue={settings.channelId}
              none="No announcements"
              options={textChannels}
              prefix="#"
            />
          </Field>
          <Field label="Birthday role" hint="Given for 24 hours. LunaEcho's role must be above it.">
            <Picker
              name="roleId"
              defaultValue={settings.roleId}
              none="No role"
              options={roles}
              prefix="@"
            />
          </Field>
          <Field label="Time zone" hint="Birthdays start at midnight here.">
            <select name="timeZone" defaultValue={settings.timeZone} className={inputClass}>
              {!timeZones.includes("UTC") && <option value="UTC">UTC</option>}
              {timeZones.map((timeZone) => (
                <option key={timeZone} value={timeZone}>
                  {timeZone.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Panel channel" hint="Where members find the button to save their birthday.">
            <Picker
              name="panelChannelId"
              defaultValue={settings.panelChannelId}
              none="No panel"
              options={textChannels}
              prefix="#"
            />
          </Field>
          <Field label="Message" hint="{user} becomes the mentions of everyone celebrating." wide>
            <textarea
              name="message"
              maxLength={maximumBirthdayMessageLength}
              defaultValue={settings.message ?? ""}
              placeholder={defaultBirthdayMessage}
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
        title="Post the birthday panel"
        description="Save a panel channel first. Posting again replaces the old panel."
      >
        <form action={postBirthdayPanel}>
          <HiddenGuild scope={scope} />
          <Button tone="neutral" icon="send">
            Post panel
          </Button>
        </form>
      </Card>

      <Card
        icon="history"
        title="Coming up"
        description="How many members celebrate on the next dates."
      >
        {dates.length === 0 ? (
          <p className="text-sm text-muted">No birthdays saved yet.</p>
        ) : (
          <ul className="divide-y divide-white/6">
            {dates.map(([date, members]) => (
              <ListItem
                key={date}
                icon="cake"
                title={date}
                supporting={`${members} member${members === 1 ? "" : "s"}`}
              />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
