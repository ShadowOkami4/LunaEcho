import type { AppLogger } from "@lunaecho/core";
import type { VoiceRoomRefusalRecorder, VoiceRoomService } from "@lunaecho/modules";

import { listen, type AnyEventListener } from "../../infrastructure/discord/bot-module.js";

/** Voice state changes open and close rooms; deleted channels are forgotten. */
export function createVoiceRoomListeners(
  service: VoiceRoomService,
  logger: AppLogger,
  loadTestBotIds: ReadonlySet<string>,
  refusals: Pick<VoiceRoomRefusalRecorder, "record">,
): readonly AnyEventListener[] {
  const lastWarned = new Map<string, number>();
  /** Once per server every ten minutes, so a busy lobby does not flood the log. */
  const warnMissing = (guildId: string, missing: readonly string[]) => {
    const now = Date.now();

    if (now - (lastWarned.get(guildId) ?? 0) >= 600_000) {
      lastWarned.set(guildId, now);
      logger.warn(
        { guildId, missing },
        "Voice rooms cannot be created: the bot lacks permissions in the lobby's category",
      );
    }
  };

  return [
    listen("voiceStateUpdate", "voice-rooms.voice-state", async (oldState, newState) => {
      const member = newState.member ?? oldState.member;
      const events = await service.handleVoiceStateChange({
        displayName: member?.displayName ?? "Voice",
        guildId: newState.guild.id,
        // Helper bots of a live load test are handled like members.
        isBot: (member?.user.bot ?? false) && !loadTestBotIds.has(newState.id),
        newChannelId: newState.channelId,
        oldChannelId: oldState.channelId,
        userId: newState.id,
      });

      for (const event of events) {
        if (event.kind === "creation-refused") {
          // Shown on the dashboard; a failed write must not stop the voice event.
          await refusals.record(newState.guild.id, event).catch((error: unknown) => {
            logger.warn({ error, guildId: newState.guild.id }, "Voice room refusal not recorded");
          });
        }

        if (event.kind === "creation-refused" && event.reason === "missing-permissions") {
          warnMissing(newState.guild.id, event.missing);
        } else {
          logger.debug({ event: event.kind, guildId: newState.guild.id }, "Voice room event");
        }
      }
    }),
    listen("channelDelete", "voice-rooms.channel-delete", async (channel) => {
      if (!channel.isDMBased()) {
        await service.handleChannelDeleted(channel.guildId, channel.id);
      }
    }),
  ];
}
