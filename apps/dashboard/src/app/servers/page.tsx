import { ServerGrid, type ServerTile } from "@/components/server-grid";
import { listManageableGuilds, requireSession } from "@/lib/access";
import { guildIconUrl, inviteUrl } from "@/lib/discord";
import { services } from "@/lib/services";

export const dynamic = "force-dynamic";

export default async function ServersPage() {
  const session = await requireSession();
  const [guilds, app] = await Promise.all([listManageableGuilds(session), services()]);
  const ready = guilds.filter((guild) => guild.botPresent).length;
  const tiles: ServerTile[] = await Promise.all(
    guilds.map(async (guild) => {
      const states = guild.botPresent ? await app.moduleSettings.getStates(guild.id) : undefined;

      return {
        href: guild.botPresent ? `/servers/${guild.id}` : undefined,
        icon: guildIconUrl(guild),
        id: guild.id,
        inviteHref: inviteUrl(guild.id),
        inviteLabel: "Add",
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
        <p className="label text-tertiary uppercase">
          Welcome back, {session.user.globalName ?? session.user.username}
        </p>
        <h1 className="display text-[clamp(3rem,7vw,4.8rem)]">
          Pick a <span className="text-gradient">server.</span>
        </h1>
        <p className="text-muted">
          {guilds.length === 0
            ? "You have no servers with the Manage Server permission yet."
            : `LunaEcho runs in ${ready} of the ${guilds.length} servers you manage.`}
        </p>
      </header>

      <ServerGrid
        servers={tiles}
        missingHint="You need the Manage Server permission there. Invite LunaEcho, then the server shows up here."
      />
    </section>
  );
}
