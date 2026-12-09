import {
  maximumStarboardIgnoredChannels,
  maximumStarboardThreshold,
  minimumStarboardThreshold,
} from "@lunaecho/modules";

import { channelTypes } from "@/lib/discord";
import { workspaceFor } from "@/lib/workspace";

import { inputClass } from "../styles";
import { Button, Card, Field, HiddenGuild, MultiPicker, Notice, Picker, SwitchField } from "../ui";
import { saveStarboardSettings } from "./actions";

export const dynamic = "force-dynamic";

export default async function StarboardPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ botId?: string; guildId: string }>;
  searchParams: Promise<{ notice?: string }>;
}>) {
  const { app, discord, guildId, scope } = await workspaceFor(params);
  app.starboard.invalidate(guildId);
  const [settings, channels] = await Promise.all([app.starboard.get(guildId), discord.channels()]);
  const textChannels = channels.filter((channel) => channel.type === channelTypes.text);

  return (
    <div className="flex flex-col gap-4">
      <Notice code={(await searchParams).notice} />
      <Card
        icon="stars"
        title="Starboard"
        description="When a message collects enough reactions with the starboard emoji, LunaEcho reposts it to a highlights channel. The copy follows the count and disappears again if stars are taken back."
      >
        <form action={saveStarboardSettings} className="grid gap-3 sm:grid-cols-2">
          <HiddenGuild scope={scope} />
          <Field label="Starboard channel" hint="Without a channel nothing is reposted.">
            <Picker
              name="channelId"
              defaultValue={settings.channelId}
              none="Off"
              options={textChannels}
              prefix="#"
            />
          </Field>
          <Field
            label="Stars needed"
            hint={`Between ${minimumStarboardThreshold} and ${maximumStarboardThreshold}.`}
          >
            <input
              name="threshold"
              type="number"
              min={minimumStarboardThreshold}
              max={maximumStarboardThreshold}
              defaultValue={settings.threshold}
              className={inputClass}
            />
          </Field>
          <Field
            label="Emoji"
            hint="One emoji such as ⭐, or a custom emoji written as <:name:id>."
          >
            <input
              name="emoji"
              defaultValue={settings.emoji}
              maxLength={64}
              className={inputClass}
            />
          </Field>
          <Field
            label="Ignored channels"
            hint={`Messages here never reach the starboard (up to ${maximumStarboardIgnoredChannels}).`}
          >
            <MultiPicker
              name="ignoredChannelIds"
              defaultValue={settings.ignoredChannelIds}
              options={textChannels}
              prefix="#"
            />
          </Field>
          <div className="sm:col-span-2">
            <SwitchField
              name="selfStar"
              label="Count the author's own star"
              description="Off by default, so nobody can star their own message onto the board."
              defaultChecked={settings.selfStar}
            />
          </div>
          <div className="sm:col-span-2">
            <Button>Save</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
