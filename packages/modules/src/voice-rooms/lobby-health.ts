/**
 * Whether LunaEcho can open rooms from a lobby, worked out from what Discord's REST API returns
 * (roles, the bot's member, channel overwrites). It mirrors `heldPermissions` in the bot's
 * DiscordVoiceRoomPlatform, which does the same with discord.js's cache: server permissions
 * narrowed by the room category's overwrites, and everything for an administrator.
 */

const bits = {
  Administrator: 1n << 3n,
  Connect: 1n << 20n,
  ManageChannels: 1n << 4n,
  ManageRoles: 1n << 28n,
  MoveMembers: 1n << 24n,
  PrioritySpeaker: 1n << 8n,
  Stream: 1n << 9n,
  ViewChannel: 1n << 10n,
} as const;

/** Without these the bot cannot open a room, move its owner, or manage the room's access. */
export const lobbyRequiredPermissions = [
  "ViewChannel",
  "Connect",
  "ManageChannels",
  "ManageRoles",
  "MoveMembers",
] as const;

/** Rooms still open without these; owners simply do not get them. */
export const lobbyOptionalPermissions = ["PrioritySpeaker", "Stream"] as const;

export type LobbyPermission =
  (typeof lobbyRequiredPermissions)[number] | (typeof lobbyOptionalPermissions)[number];

/** A channel overwrite as Discord's API sends it: type 0 is a role, 1 a member. */
export type ApiOverwrite = Readonly<{ allow: string; deny: string; id: string; type: number }>;

export type ApiChannelLike = Readonly<{
  id: string;
  parent_id?: string | null;
  permission_overwrites?: readonly ApiOverwrite[];
}>;

export type BotGuildContext = Readonly<{
  botRoleIds: readonly string[];
  botUserId: string;
  guildId: string;
  ownerId: string;
  roles: readonly Readonly<{ id: string; permissions: string }>[];
}>;

/** The bot's server-wide permissions, or null when it may do everything (owner or administrator). */
export function serverPermissions(context: BotGuildContext): bigint | null {
  if (context.ownerId === context.botUserId) {
    return null;
  }

  const held = new Set([context.guildId, ...context.botRoleIds]);
  const permissions = context.roles
    .filter((role) => held.has(role.id))
    .reduce((all, role) => all | BigInt(role.permissions), 0n);

  return (permissions & bits.Administrator) === 0n ? permissions : null;
}

/** Discord's overwrite order: @everyone, then all of the member's roles together, then the member. */
export function channelPermissions(
  context: BotGuildContext,
  base: bigint,
  overwrites: readonly ApiOverwrite[],
): bigint {
  let permissions = base;
  const everyone = overwrites.find((overwrite) => overwrite.id === context.guildId);

  if (everyone !== undefined) {
    permissions = (permissions & ~BigInt(everyone.deny)) | BigInt(everyone.allow);
  }

  const roleIds = new Set(context.botRoleIds);
  let roleAllow = 0n;
  let roleDeny = 0n;

  for (const overwrite of overwrites) {
    if (overwrite.type === 0 && roleIds.has(overwrite.id)) {
      roleAllow |= BigInt(overwrite.allow);
      roleDeny |= BigInt(overwrite.deny);
    }
  }

  permissions = (permissions & ~roleDeny) | roleAllow;
  const member = overwrites.find(
    (overwrite) => overwrite.type === 1 && overwrite.id === context.botUserId,
  );

  return member === undefined
    ? permissions
    : (permissions & ~BigInt(member.deny)) | BigInt(member.allow);
}

/**
 * What the bot may grant in a new channel under `parent`: its server permissions narrowed by the
 * category's overwrites. Null for an administrator. A category it cannot find narrows nothing,
 * just as in the bot.
 */
export function heldPermissions(
  context: BotGuildContext,
  parent: ApiChannelLike | undefined,
): bigint | null {
  const base = serverPermissions(context);

  if (base === null || parent === undefined) {
    return base;
  }

  return base & channelPermissions(context, base, parent.permission_overwrites ?? []);
}

export type LobbyHealth = Readonly<{
  /** False when the lobby is missing from the bot's channel list or it lacks View Channel there. */
  canSeeLobby: boolean;
  /** The category new rooms go into, or null when they are created outside any category. */
  categoryId: string | null;
  missingOptional: readonly LobbyPermission[];
  missingRequired: readonly LobbyPermission[];
}>;

export function lobbyHealth(
  context: BotGuildContext,
  lobby: Readonly<{ categoryId: string | null; channelId: string }>,
  channels: readonly ApiChannelLike[],
): LobbyHealth {
  const byId = new Map(channels.map((channel) => [channel.id, channel]));
  const lobbyChannel = byId.get(lobby.channelId);
  const categoryId = lobby.categoryId ?? lobbyChannel?.parent_id ?? null;
  const held = heldPermissions(context, categoryId === null ? undefined : byId.get(categoryId));
  const base = serverPermissions(context);
  const canSeeLobby =
    lobbyChannel !== undefined &&
    (base === null ||
      (channelPermissions(context, base, lobbyChannel.permission_overwrites ?? []) &
        bits.ViewChannel) !==
        0n);
  const lacks = (name: LobbyPermission) => held !== null && (held & bits[name]) === 0n;

  return {
    canSeeLobby,
    categoryId,
    missingOptional: lobbyOptionalPermissions.filter(lacks),
    missingRequired: lobbyRequiredPermissions.filter(lacks),
  };
}
