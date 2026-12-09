import { describe, expect, it } from "vitest";

import {
  heldPermissions,
  lobbyHealth,
  type ApiChannelLike,
  type BotGuildContext,
} from "../src/index.js";

const viewChannel = 1n << 10n;
const connect = 1n << 20n;
const manageChannels = 1n << 4n;
const manageRoles = 1n << 28n;
const moveMembers = 1n << 24n;
const prioritySpeaker = 1n << 8n;
const stream = 1n << 9n;
const administrator = 1n << 3n;
const everything = viewChannel | connect | manageChannels | manageRoles | moveMembers;

function context(permissions: bigint, overrides: Partial<BotGuildContext> = {}): BotGuildContext {
  return {
    botRoleIds: ["bot-role"],
    botUserId: "bot",
    guildId: "guild",
    ownerId: "owner",
    roles: [
      { id: "guild", permissions: "0" },
      { id: "bot-role", permissions: permissions.toString() },
      { id: "other-role", permissions: administrator.toString() },
    ],
    ...overrides,
  };
}

const overwrite = (id: string, type: number, allow = 0n, deny = 0n) => ({
  allow: allow.toString(),
  deny: deny.toString(),
  id,
  type,
});

const lobby = { categoryId: null, channelId: "lobby" };

function channels(
  categoryOverwrites: ApiChannelLike["permission_overwrites"] = [],
  lobbyOverwrites: ApiChannelLike["permission_overwrites"] = [],
): ApiChannelLike[] {
  return [
    { id: "category", parent_id: null, permission_overwrites: categoryOverwrites },
    { id: "lobby", parent_id: "category", permission_overwrites: lobbyOverwrites },
  ];
}

describe("heldPermissions", () => {
  it("combines @everyone and the bot's roles, ignoring roles it does not have", () => {
    const withEveryone = context(connect, {
      roles: [
        { id: "guild", permissions: viewChannel.toString() },
        { id: "bot-role", permissions: connect.toString() },
        { id: "other-role", permissions: administrator.toString() },
      ],
    });

    expect(heldPermissions(withEveryone, undefined)).toBe(viewChannel | connect);
  });

  it("is null for an administrator and for the server owner", () => {
    expect(heldPermissions(context(administrator), undefined)).toBeNull();
    expect(heldPermissions(context(0n, { ownerId: "bot" }), undefined)).toBeNull();
  });

  it("applies @everyone, then all role overwrites together, then the member overwrite", () => {
    const category: ApiChannelLike = {
      id: "category",
      permission_overwrites: [
        overwrite("guild", 0, 0n, connect | moveMembers),
        // A role allow wins over a role deny on the same level.
        overwrite("bot-role", 0, connect, viewChannel),
        overwrite("unrelated", 0, moveMembers),
        overwrite("bot", 1, viewChannel),
      ],
    };

    expect(heldPermissions(context(everything), category)).toBe(
      everything & ~moveMembers & (viewChannel | connect | manageChannels | manageRoles),
    );
  });

  it("never grants more than the server permissions, like the bot's own check", () => {
    const category: ApiChannelLike = {
      id: "category",
      permission_overwrites: [overwrite("bot", 1, manageRoles)],
    };

    expect(heldPermissions(context(viewChannel), category)).toBe(viewChannel);
  });
});

describe("lobbyHealth", () => {
  it("reports a lobby that is ready", () => {
    expect(lobbyHealth(context(everything | prioritySpeaker | stream), lobby, channels())).toEqual({
      canSeeLobby: true,
      categoryId: "category",
      missingOptional: [],
      missingRequired: [],
    });
  });

  it("lists the required and optional permissions the category denies", () => {
    const health = lobbyHealth(
      context(everything),
      lobby,
      channels([overwrite("guild", 0, 0n, moveMembers | manageRoles)]),
    );

    expect(health.missingRequired).toEqual(["ManageRoles", "MoveMembers"]);
    expect(health.missingOptional).toEqual(["PrioritySpeaker", "Stream"]);
    expect(health.canSeeLobby).toBe(true);
  });

  it("checks the category saved with the lobby instead of the lobby's own", () => {
    const health = lobbyHealth(context(everything), { ...lobby, categoryId: "rooms" }, [
      ...channels([overwrite("guild", 0, 0n, everything)]),
      { id: "rooms", permission_overwrites: [] },
    ]);

    expect(health).toMatchObject({ categoryId: "rooms", missingRequired: [] });
  });

  it("flags a lobby the bot cannot see, or one missing from its channel list", () => {
    const hidden = lobbyHealth(
      context(everything),
      lobby,
      channels([], [overwrite("guild", 0, 0n, viewChannel)]),
    );
    expect(hidden.canSeeLobby).toBe(false);
    expect(hidden.missingRequired).toEqual([]);

    expect(lobbyHealth(context(everything), lobby, []).canSeeLobby).toBe(false);
  });

  it("finds nothing missing for an administrator, even in a hidden lobby", () => {
    const health = lobbyHealth(
      context(administrator),
      lobby,
      channels([overwrite("guild", 0, 0n, everything)], [overwrite("guild", 0, 0n, viewChannel)]),
    );

    expect(health).toMatchObject({ canSeeLobby: true, missingOptional: [], missingRequired: [] });
  });
});
