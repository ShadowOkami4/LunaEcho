import Link from "next/link";

import { Icon } from "@/components/icon";
import { ServerGrid, type ServerTile } from "@/components/server-grid";
import { listManageableGuilds } from "@/lib/access";
import { customBotInviteUrl, guildIconUrl } from "@/lib/discord";
import { requireCustomBot } from "@/lib/workspace";

export const dynamic = "force-dynamic";

/**
 * One Custom bot's servers: where the signed-in owner may manage the server, with the bot's own
 * settings for each. LunaEcho's settings in the same server stay separate, under /servers.
 */
export default async function CustomBotServersPage({
  params,
}: Readonly<{ params: Promise<{ botId: string }> }>) {
  const { botId } = await params;
  const { app, bot, identity, session } = await requireCustomBot(botId);
  const guilds = await listManageableGuilds(session, identity);
  const ready = guilds.filter((guild) => guild.botPresent).length;
  const tiles: ServerTile[] = await Promise.all(
    guilds.map(async (guild) => {
      const states = guild.botPresent ? await app.moduleSettings.getStates(guild.id) : undefined;

      return {
        href: guild.botPresent ? `/bots/${bot.id}/servers/${guild.id}` : undefined,
        icon: guildIconUrl(guild),
        id: guild.id,
        inviteHref: customBotInviteUrl(bot.applicationId),
        inviteLabel: `Add ${bot.name}`,
        members: guild.approximate_member_count,
        modules:
          states === undefined
            ? undefined
            : { enabled: states.filter((state) => state.enabled).length, total: states.length },
        name: guild.name,
      };
    }),
  );

  return (
    <section className="flex flex-col gap-8 pt-4">
      <header className="rise flex flex-col gap-2">
        <Link
          href="/bots"
          className="inline-flex items-center gap-1 self-start text-sm text-muted hover:text-on-surface"
        >
          <Icon name="arrowBack" className="size-4" />
          Custom bots
        </Link>
        <h1 className="display text-[clamp(3rem,7vw,4.8rem)]">
          <span className="text-gradient">{bot.name}</span>
        </h1>
        <p className="max-w-3xl text-muted">
          {bot.name} is in {ready} of the {guilds.length} servers you manage. Its settings are its
          own, separate from LunaEcho&apos;s.
        </p>
      </header>

      <ServerGrid
        servers={tiles}
        missingHint={`You need the Manage Server permission there. Invite ${bot.name}, then the server shows up here.`}
      />
    </section>
  );
}
