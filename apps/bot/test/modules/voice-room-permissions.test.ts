import { lobbyHealth, lobbyOptionalPermissions, lobbyRequiredPermissions } from "@lunaecho/modules";
import { PermissionFlagsBits } from "discord.js";
import { describe, expect, it } from "vitest";

import { limitOverwrites } from "../../src/modules/voice-rooms/discord-voice-room-platform.js";

const { Connect, ManageRoles, PrioritySpeaker, SendMessages, Speak, Stream, ViewChannel } =
  PermissionFlagsBits;

describe("limitOverwrites", () => {
  // The overwrites from the failed production request, for a bot without Priority Speaker/Stream.
  const owner = { allow: [ViewChannel, Connect, Speak, Stream, PrioritySpeaker], id: "owner" };
  const everyone = { deny: [ViewChannel], id: "guild" };

  it("keeps only the permissions the bot holds, so Discord accepts the new room", () => {
    const held = ViewChannel | Connect | Speak;

    expect(limitOverwrites([everyone, owner], held)).toEqual([
      { allow: 0n, deny: ViewChannel, id: "guild" },
      { allow: ViewChannel | Connect | Speak, deny: 0n, id: "owner" },
    ]);
  });

  it("drops Manage Permissions and overwrites left empty", () => {
    const lobbyStaff = { allow: [ManageRoles], deny: [SendMessages], id: "staff" };

    expect(limitOverwrites([lobbyStaff], ManageRoles | ViewChannel)).toEqual([]);
  });

  it("changes nothing for an administrator", () => {
    expect(limitOverwrites([everyone, owner], null)).toEqual([everyone, owner]);
  });
});

describe("the dashboard's lobby check", () => {
  it("uses the same permission bits as discord.js", () => {
    for (const name of [...lobbyRequiredPermissions, ...lobbyOptionalPermissions]) {
      const health = lobbyHealth(
        {
          botRoleIds: ["role"],
          botUserId: "bot",
          guildId: "guild",
          ownerId: "owner",
          roles: [{ id: "role", permissions: PermissionFlagsBits[name].toString() }],
        },
        { categoryId: null, channelId: "lobby" },
        [{ id: "lobby" }],
      );

      expect([...health.missingRequired, ...health.missingOptional]).not.toContain(name);
      expect(health.missingRequired.length + health.missingOptional.length).toBe(6);
    }
  });
});
