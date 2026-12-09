import {
  formatTrackDuration,
  type ControlResult,
  type LoopMode,
  type MusicRequester,
  type MusicService,
  type MusicSettingsService,
  type MusicTrack,
  type SessionSnapshot,
} from "@lunaecho/modules";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
  type Guild,
  type Interaction,
  type MessageActionRowComponentBuilder,
} from "discord.js";

import type { PanelOptions } from "../../infrastructure/discord/components/panel.js";
import { lunaEmoji } from "../../infrastructure/discord/luna-emojis.js";

export const musicPanelPrefix = "music:";

export const musicPanelActions = [
  "pause",
  "skip",
  "stop",
  "loop",
  "shuffle",
  "volume-down",
  "volume-up",
  "refresh",
] as const;

export type MusicPanelAction = (typeof musicPanelActions)[number];

const visibleQueueEntries = 5;
const volumeStep = 10;
const nextLoopMode = { off: "track", queue: "off", track: "queue" } as const satisfies Record<
  LoopMode,
  LoopMode
>;
const loopLabels = { off: "Loop off", queue: "Loop queue", track: "Loop song" } as const;

export const controlMessages = {
  done: "",
  "no-session": "Nothing is playing right now.",
  "not-allowed": "Only members with the DJ role can do that here.",
  "not-in-channel": "Join the voice channel the music is playing in first.",
} as const satisfies Record<ControlResult, string>;

export function formatTrack(track: MusicTrack): string {
  const title = track.uri === null ? track.title : `[${track.title}](${track.uri})`;
  const duration = track.isStream ? "live" : formatTrackDuration(track.durationMilliseconds);
  return `${title} · ${track.author} · \`${duration}\``;
}

/** Who is acting, from any interaction inside a cached guild. */
export async function resolveMusicRequester(
  settings: MusicSettingsService,
  interaction: Interaction<"cached">,
): Promise<MusicRequester> {
  const djRoleId = (await settings.get(interaction.guildId)).djRoleId;
  const voiceChannelId =
    interaction.guild.voiceStates.cache.get(interaction.user.id)?.channelId ?? null;

  return {
    voiceChannelBlockers:
      voiceChannelId === null ? [] : voiceChannelBlockers(interaction.guild, voiceChannelId),
    isDj:
      interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild) ||
      (djRoleId !== null && interaction.member.roles.cache.has(djRoleId)),
    textChannelId: interaction.channelId,
    userId: interaction.user.id,
    voiceChannelId,
  };
}

const voicePermissionNames = {
  Connect: "Connect",
  Speak: "Speak",
  ViewChannel: "View Channel",
} as const;

/** What keeps LunaEcho out of a voice channel, in words for the member. Empty when it can join. */
export function voiceChannelBlockers(guild: Guild, channelId: string): string[] {
  const channel = guild.channels.cache.get(channelId);
  const me = guild.members.me;

  // A channel the bot cannot see is not even in its cache.
  if (channel === undefined) {
    return ["View Channel"];
  }

  if (me === null || !channel.isVoiceBased()) {
    return [];
  }

  const permissions = channel.permissionsFor(me);
  const missing: string[] = Object.entries(voicePermissionNames)
    .filter(
      ([flag]) => !permissions.has(PermissionFlagsBits[flag as keyof typeof voicePermissionNames]),
    )
    .map(([, name]) => name);

  if (channel.full && !permissions.has(PermissionFlagsBits.MoveMembers)) {
    missing.push("a free spot (the channel is full)");
  }

  return missing;
}

function button(
  action: MusicPanelAction,
  label: string,
  emoji: string,
  style: ButtonStyle = ButtonStyle.Secondary,
): ButtonBuilder {
  return new ButtonBuilder()
    .setCustomId(`${musicPanelPrefix}${action}`)
    .setEmoji(emoji)
    .setLabel(label)
    .setStyle(style);
}

/** Shortens long titles so a queue line stays on one or two lines. */
function shorten(value: string, maximum: number): string {
  return value.length <= maximum ? value : `${value.slice(0, maximum - 1).trimEnd()}…`;
}

/** Square brackets would end a markdown link early. */
const linkText = (value: string) => value.replaceAll("[", "(").replaceAll("]", ")");

function trackLink(track: MusicTrack, maximum: number): string {
  const title = linkText(shorten(track.title, maximum));
  return track.uri === null ? `**${title}**` : `**[${title}](${track.uri})**`;
}

function trackLength(track: MusicTrack): string {
  return track.isStream ? "LIVE" : formatTrackDuration(track.durationMilliseconds);
}

/** Ten blocks that fill with the volume (0–100 % fills them all). */
function volumeBar(volume: number): string {
  const filled = Math.round(Math.min(100, Math.max(0, volume)) / 10);
  return `${"▰".repeat(filled)}${"▱".repeat(10 - filled)}`;
}

const loopNames = {
  off: "Loop off",
  queue: "Looping the queue",
  track: "Looping this song",
} as const;

/**
 * The player: the song with its cover beside it, the controls right below, the queue, and the
 * volume. Every part is a Components V2 piece, so it reads like an app rather than a message.
 */
export function createMusicPlayerPanel(
  session: SessionSnapshot | undefined,
  notice?: string,
): PanelOptions {
  const noticeBlock =
    notice === undefined || notice === ""
      ? []
      : [{ content: `> ${notice}`, kind: "text" } as const];

  if (session?.current === undefined) {
    return {
      blocks: noticeBlock,
      body: "Join a voice channel and start a song with `/music play`. Songs, playlists and links all work.",
      eyebrow: "Music",
      title: "Nothing is playing",
      tone: "neutral",
    };
  }

  const current = session.current;
  const upcoming = session.upcoming.slice(0, visibleQueueEntries);
  const hidden = session.upcoming.length - upcoming.length;
  const queueLength = session.upcoming.reduce(
    (total, track) => total + (track.isStream ? 0 : track.durationMilliseconds),
    0,
  );
  const controls = new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
    session.paused
      ? button("pause", "Resume", lunaEmoji("play", "▶️"), ButtonStyle.Success)
      : button("pause", "Pause", lunaEmoji("pause", "⏸️"), ButtonStyle.Primary),
    button("skip", "Skip", lunaEmoji("skip", "⏭️")),
    button("stop", "Stop", lunaEmoji("stop", "⏹️"), ButtonStyle.Danger),
    button(
      "loop",
      loopLabels[session.loopMode],
      session.loopMode === "track" ? lunaEmoji("loop-one", "🔂") : lunaEmoji("loop", "🔁"),
      session.loopMode === "off" ? ButtonStyle.Secondary : ButtonStyle.Success,
    ),
    button("shuffle", "Shuffle", lunaEmoji("shuffle", "🔀")),
  );
  const levels = new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
    button("volume-down", `${volumeStep}`, lunaEmoji("volume-down", "🔉")),
    button("volume-up", `${volumeStep}`, lunaEmoji("volume-up", "🔊")),
    button("refresh", "Refresh", lunaEmoji("refresh", "🔄")),
  );
  const queue =
    upcoming.length === 0
      ? "-# Nothing queued. Add songs with `/music play`; the player leaves when the queue runs out."
      : [
          ...upcoming.map(
            (track, index) =>
              `\`${String(index + 1).padStart(2, "0")}\` ${trackLink(track, 56)}\n-# ${shorten(track.author, 48)} · ${trackLength(track)} · <@${track.requesterId}>`,
          ),
          ...(hidden > 0 ? [`-# …and ${hidden} more`] : []),
        ].join("\n");

  return {
    blocks: [
      ...noticeBlock,
      { kind: "row", row: controls },
      { kind: "separator" },
      {
        content: [
          `### Up next`,
          `-# ${session.upcoming.length} ${session.upcoming.length === 1 ? "song" : "songs"}${queueLength > 0 ? ` · ${formatTrackDuration(queueLength)}` : ""}`,
          queue,
        ].join("\n"),
        kind: "text",
      },
      { kind: "separator" },
      {
        content: `${lunaEmoji("volume-up", "🔊")} **${session.volume}%** \`${volumeBar(session.volume)}\` · ${loopNames[session.loopMode]}`,
        kind: "text",
      },
      { kind: "row", row: levels },
    ],
    body: [
      `**${shorten(current.author, 80)}**`,
      `-# \`${trackLength(current)}\` · requested by <@${current.requesterId}> · in <#${session.voiceChannelId}>`,
    ].join("\n"),
    eyebrow: session.paused ? "Music · paused" : "Music · now playing",
    thumbnailUrl: current.artworkUrl ?? null,
    title: trackLink(current, 90).replaceAll("**", ""),
    tone: session.paused ? "warning" : "info",
  };
}

/** Runs one panel button against the music service. */
export function runMusicPanelAction(
  music: MusicService,
  guildId: string,
  requester: MusicRequester,
  action: MusicPanelAction,
): Promise<ControlResult> {
  const session = music.getSession(guildId);

  switch (action) {
    case "pause":
      return music.setPaused(guildId, requester, session?.paused !== true);
    case "skip":
      return music.skip(guildId, requester);
    case "stop":
      return music.stop(guildId, requester);
    case "loop":
      return music.setLoopMode(guildId, requester, nextLoopMode[session?.loopMode ?? "off"]);
    case "shuffle":
      return music.shuffle(guildId, requester);
    case "volume-down":
    case "volume-up":
      return music.setVolume(
        guildId,
        requester,
        (session?.volume ?? 0) + (action === "volume-up" ? volumeStep : -volumeStep),
      );
    case "refresh":
      return Promise.resolve(session === undefined ? "no-session" : "done");
  }
}
