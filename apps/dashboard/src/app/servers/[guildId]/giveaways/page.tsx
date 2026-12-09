import {
  maximumGiveawayDescriptionLength,
  maximumGiveawayPrizeLength,
  maximumGiveawayWinners,
  maximumRunningGiveaways,
} from "@lunaecho/modules";

import { channelTypes } from "@/lib/discord";
import { workspaceFor } from "@/lib/workspace";

import { inputClass, textAreaClass } from "../styles";
import { Button, Card, Chip, Field, HiddenGuild, ListItem, Notice, Picker } from "../ui";
import { changeGiveaway, startGiveaway } from "./actions";

export const dynamic = "force-dynamic";

export default async function GiveawaysPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ botId?: string; guildId: string }>;
  searchParams: Promise<{ notice?: string }>;
}>) {
  const { app, discord, guildId, scope } = await workspaceFor(params);
  const [available, giveaways, channels, roles] = await Promise.all([
    app.entitlements.canUse(guildId, "giveaways"),
    app.giveaways.list(guildId),
    discord.channels(),
    discord.roles(),
  ]);
  const textChannels = channels.filter((channel) => channel.type === channelTypes.text);
  const channelName = new Map(channels.map((channel) => [channel.id, channel.name]));
  const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

  if (!available) {
    return (
      <Card
        icon="redeem"
        title="Giveaways"
        description="Giveaways are part of Custom: your own bot with its own resources. They are not included in the free Cloud plan."
      >
        <p className="text-sm text-muted">Get Custom on the Custom bots page to run giveaways.</p>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Notice code={(await searchParams).notice} />
      <Card
        icon="redeem"
        title="Start a giveaway"
        description={`Members join with a button. When time is up, LunaEcho draws the winners at random among entrants still in the server and announces them. Up to ${maximumRunningGiveaways} can run at once.`}
      >
        <form action={startGiveaway} className="grid gap-3 sm:grid-cols-2">
          <HiddenGuild scope={scope} />
          <Field label="Prize">
            <input
              name="prize"
              required
              maxLength={maximumGiveawayPrizeLength}
              placeholder="One month of Nitro"
              className={inputClass}
            />
          </Field>
          <Field label="Channel">
            <Picker name="channelId" defaultValue={null} options={textChannels} prefix="#" />
          </Field>
          <Field label="Description" hint="Optional." wide>
            <textarea
              name="description"
              maxLength={maximumGiveawayDescriptionLength}
              placeholder="Thanks for 1,000 members!"
              className={textAreaClass}
            />
          </Field>
          <Field label="Runs for">
            <div className="flex gap-2">
              <input
                name="duration"
                type="number"
                min={1}
                max={720}
                defaultValue={1}
                required
                className={`${inputClass} w-24`}
              />
              <select name="durationUnit" defaultValue="days" className={`${inputClass} flex-1`}>
                <option value="minutes">minutes</option>
                <option value="hours">hours</option>
                <option value="days">days</option>
              </select>
            </div>
          </Field>
          <Field label="Winners">
            <input
              name="winnerCount"
              type="number"
              min={1}
              max={maximumGiveawayWinners}
              defaultValue={1}
              required
              className={inputClass}
            />
          </Field>
          <Field label="Only for members with" hint="Optional. Others cannot join." wide>
            <Picker
              name="requiredRoleId"
              defaultValue={null}
              none="Everyone may join"
              options={roles}
              prefix="@"
            />
          </Field>
          <div className="sm:col-span-2">
            <Button icon="send">Start giveaway</Button>
          </div>
        </form>
      </Card>

      <Card
        icon="history"
        title="Giveaways"
        description="Running giveaways first, then the last 25 that finished."
      >
        {giveaways.length === 0 ? (
          <p className="text-sm text-muted">No giveaways yet.</p>
        ) : (
          <ul className="divide-y divide-white/6">
            {giveaways.map((giveaway) => (
              <ListItem
                key={giveaway.id}
                icon="redeem"
                title={giveaway.prize}
                supporting={`#${channelName.get(giveaway.channelId) ?? "deleted channel"} · ${
                  giveaway.status === "running"
                    ? `ends ${dateFormat.format(giveaway.endsAt)}`
                    : giveaway.status === "cancelled"
                      ? "cancelled"
                      : `${giveaway.winnerIds.length} winner${giveaway.winnerIds.length === 1 ? "" : "s"} drawn`
                }`}
              >
                <Chip tone={giveaway.status === "running" ? "success" : "neutral"}>
                  {giveaway.status === "running"
                    ? "Running"
                    : giveaway.status === "ended"
                      ? "Ended"
                      : "Cancelled"}
                </Chip>
                {giveaway.status !== "cancelled" && (
                  <form action={changeGiveaway} className="flex gap-2">
                    <HiddenGuild scope={scope} />
                    <input type="hidden" name="giveawayId" value={giveaway.id} />
                    <input
                      type="hidden"
                      name="change"
                      value={giveaway.status === "running" ? "end" : "reroll"}
                    />
                    <Button tone="neutral">
                      {giveaway.status === "running" ? "End now" : "Reroll"}
                    </Button>
                  </form>
                )}
                {giveaway.status === "running" && (
                  <form action={changeGiveaway}>
                    <HiddenGuild scope={scope} />
                    <input type="hidden" name="giveawayId" value={giveaway.id} />
                    <input type="hidden" name="change" value="cancel" />
                    <Button tone="remove">Cancel</Button>
                  </form>
                )}
              </ListItem>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
