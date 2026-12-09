import {
  defaultRoomNameTemplate,
  describeRefusal,
  lobbyHealth,
  maximumLobbiesPerGuild,
  maximumRoomUserLimit,
  permissionLabel,
  type LobbyHealth,
} from "@lunaecho/modules";

import { Icon } from "@/components/icon";
import { channelTypes } from "@/lib/discord";
import { since } from "@/lib/since";
import { workspaceFor } from "@/lib/workspace";

import { removeVoiceLobby, saveVoiceLobby } from "../actions";
import {
  Button,
  Card,
  Chip,
  Field,
  HiddenGuild,
  inputClass,
  ListItem,
  Notice,
  Picker,
} from "../ui";

const warningClass =
  "flex items-start gap-2 rounded-m3-md bg-danger-container px-3 py-2 text-sm text-on-danger-container";

/** Why rooms from one lobby may not open, in words a server admin can act on. */
function LobbyStatus({
  channelName,
  health,
}: Readonly<{ channelName: ReadonlyMap<string, string>; health: LobbyHealth | undefined }>) {
  if (health === undefined) {
    return (
      <span className="block text-xs text-faint">
        LunaEcho could not check its permissions here right now.
      </span>
    );
  }

  const healthy = health.canSeeLobby && health.missingRequired.length === 0;

  return (
    <span className="flex flex-col gap-2">
      {!health.canSeeLobby && (
        <span role="alert" className={warningClass}>
          <Icon name="visibilityOff" className="mt-0.5 size-4 shrink-0" />
          <span>
            LunaEcho can&apos;t see this channel, so nobody who joins it gets a room. Give LunaEcho
            View Channel on the lobby, or pick a lobby it can see.
          </span>
        </span>
      )}
      {health.missingRequired.length > 0 && (
        <span role="alert" className={warningClass}>
          <Icon name="error" className="mt-0.5 size-4 shrink-0" />
          <span>
            Rooms can&apos;t open: LunaEcho lacks{" "}
            {health.missingRequired.map(permissionLabel).join(", ")} in{" "}
            {categoryLabel(health.categoryId, channelName)}.
          </span>
        </span>
      )}
      <span className="flex flex-wrap gap-2">
        {healthy && (
          <Chip icon="checkCircle" tone="success">
            Ready
          </Chip>
        )}
        {health.missingOptional.length > 0 && (
          <Chip icon="info">
            Owners won&apos;t get {health.missingOptional.map(permissionLabel).join(" or ")}
          </Chip>
        )}
      </span>
    </span>
  );
}

export const dynamic = "force-dynamic";

export default async function VoiceRoomsPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ botId?: string; guildId: string }>;
  searchParams: Promise<{ notice?: string }>;
}>) {
  const { app, discord, guildId, scope } = await workspaceFor(params);
  const [lobbies, rooms, channels, botContext, refusal] = await Promise.all([
    app.voiceRooms.listLobbies(guildId),
    app.voiceRooms.listRooms(guildId),
    discord.channels(),
    // The page still works when Discord will not say; the status then says it is unknown.
    discord.botContext().catch(() => undefined),
    app.voiceRooms.lastRefusal(guildId),
  ]);
  const channelName = new Map(channels.map((channel) => [channel.id, channel.name]));
  const lobbyIds = new Set(lobbies.map((lobby) => lobby.channelId));
  const roomIds = new Set(rooms.map((room) => room.channelId));
  const voiceChannels = channels.filter(
    (channel) =>
      channel.type === channelTypes.voice && !lobbyIds.has(channel.id) && !roomIds.has(channel.id),
  );
  const categories = channels.filter((channel) => channel.type === channelTypes.category);
  // "GAMING › New Lobby": the category tells channels with similar names apart.
  const placed = (channel: (typeof channels)[number]) => {
    const category =
      channel.parent_id === null || channel.parent_id === undefined
        ? undefined
        : channelName.get(channel.parent_id);
    return category === undefined ? channel.name : `${category} › ${channel.name}`;
  };
  const voiceChannelOptions = voiceChannels.map((channel) => ({
    id: channel.id,
    name: placed(channel),
  }));
  const now = Date.now();
  const healthOf = new Map(
    lobbies.map((lobby) => [
      lobby.channelId,
      botContext === undefined ? undefined : lobbyHealth(botContext, lobby, channels),
    ]),
  );

  return (
    <div className="flex flex-col gap-4">
      <Notice code={(await searchParams).notice} />

      <Card
        icon="headphones"
        title="Lobbies"
        description={`Joining a lobby opens a private room for that member. LunaEcho needs View Channel, Connect, Manage Channels, Manage Permissions, and Move Members in the lobby's category. ${lobbies.length}/${maximumLobbiesPerGuild} lobbies · ${rooms.length} rooms open now.`}
      >
        {lobbies.length === 0 ? (
          <p className="text-sm text-muted">No lobbies yet. Pick a voice channel below.</p>
        ) : (
          <ul className="divide-y divide-outline/60">
            {lobbies.map((lobby) => (
              <ListItem
                key={lobby.channelId}
                icon="headphones"
                title={(() => {
                  const channel = channels.find((candidate) => candidate.id === lobby.channelId);
                  return channel === undefined
                    ? `Deleted channel (${lobby.channelId})`
                    : placed(channel);
                })()}
                supporting={
                  <span className="flex flex-col gap-2">
                    <span>
                      Room name “{lobby.nameTemplate}” · limit{" "}
                      {lobby.userLimit === 0 ? "none" : lobby.userLimit} · category{" "}
                      {lobby.categoryId === null
                        ? "same as lobby"
                        : (channelName.get(lobby.categoryId) ?? lobby.categoryId)}
                    </span>
                    <LobbyStatus channelName={channelName} health={healthOf.get(lobby.channelId)} />
                  </span>
                }
              >
                <form action={removeVoiceLobby}>
                  <HiddenGuild scope={scope} />
                  <input type="hidden" name="channelId" value={lobby.channelId} />
                  <Button tone="remove" icon="delete">
                    Remove
                  </Button>
                </form>
              </ListItem>
            ))}
          </ul>
        )}
      </Card>

      <Card
        icon="history"
        title="Last room not opened"
        description="The most recent reason LunaEcho did not open a room on this server. It updates at most once a minute."
      >
        {refusal === undefined ? (
          <p className="text-sm text-muted">No room has been refused yet.</p>
        ) : (
          <p className="flex items-start gap-2 text-sm">
            <Icon name="info" className="mt-0.5 size-4 shrink-0 text-muted" />
            <span>
              {describeRefusal(refusal)}{" "}
              <time dateTime={refusal.refusedAt.toISOString()} className="text-faint">
                {since(refusal.refusedAt, now)}
              </time>
            </span>
          </p>
        )}
      </Card>

      <Card
        icon="add"
        title="Add a lobby"
        description="Use {user} in the name to insert the owner's display name."
      >
        <form action={saveVoiceLobby} className="grid gap-3 sm:grid-cols-2">
          <HiddenGuild scope={scope} />
          <Field
            label="Voice channel"
            hint="Members join this channel to get a room. Lobbies and open rooms are not listed."
          >
            <Picker
              name="channelId"
              defaultValue={null}
              options={voiceChannelOptions}
              prefix="🔊 "
            />
          </Field>
          <label className="flex flex-col gap-1 text-sm">
            Category for new rooms
            <select name="categoryId" className={inputClass}>
              <option value="">Same as the lobby</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Room name
            <input
              name="nameTemplate"
              defaultValue={defaultRoomNameTemplate}
              maxLength={100}
              required
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Member limit (0 = none)
            <input
              name="userLimit"
              type="number"
              min={0}
              max={maximumRoomUserLimit}
              defaultValue={0}
              className={inputClass}
            />
          </label>
          <div className="sm:col-span-2">
            <Button icon="add">Add lobby</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

function categoryLabel(
  categoryId: string | null,
  channelName: ReadonlyMap<string, string>,
): string {
  return categoryId === null
    ? "the server (rooms open outside any category)"
    : `the ${channelName.get(categoryId) ?? categoryId} category`;
}
