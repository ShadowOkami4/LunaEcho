import {
  moduleCatalog,
  planNames,
  runtimeModeNames,
  type EntitlementService,
  type RuntimeMode,
} from "@lunaecho/core";
import type { ModuleSettingsService } from "@lunaecho/modules";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  GuildPremiumTier,
  GuildVerificationLevel,
  InteractionContextType,
  SlashCommandBuilder,
  version as discordJsVersion,
  type ChatInputCommandInteraction,
  type MessageActionRowComponentBuilder,
  type RESTPostAPIChatInputApplicationCommandsJSONBody,
} from "discord.js";

import type { BuildInfo } from "../../app/build-info.js";
import type { ChatInputCommand } from "../../infrastructure/discord/commands/chat-input-command.js";
import { respondWithPanelEphemerally } from "../../infrastructure/discord/commands/interaction-responder.js";
import type { PanelBlock } from "../../infrastructure/discord/components/panel.js";
import type { MusicNodeStatus } from "../music/music-module.js";
import { formatDuration } from "./format-duration.js";

export const infoCommandData: RESTPostAPIChatInputApplicationCommandsJSONBody =
  new SlashCommandBuilder()
    .setName("info")
    .setDescription("Show information about this server, a member, or LunaEcho.")
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((subcommand) =>
      subcommand.setName("server").setDescription("Show information about this server."),
    )
    .addSubcommand((subcommand) =>
      subcommand
        .setName("user")
        .setDescription("Show information about a member.")
        .addUserOption((option) => option.setName("member").setDescription("Defaults to you.")),
    )
    .addSubcommand((subcommand) =>
      subcommand
        .setName("bot")
        .setDescription("Show LunaEcho's version, health, and what runs on this server."),
    )
    .toJSON();

/** What /info bot reports besides Discord itself. */
export type InfoCommandDependencies = Readonly<{
  build: BuildInfo;
  entitlements: EntitlementService;
  moduleSettings: ModuleSettingsService;
  musicStatus: () => MusicNodeStatus;
  /** Round trip to the database in milliseconds; rejects when it is unreachable. */
  pingDatabase: () => Promise<number>;
  runtimeMode: RuntimeMode;
}>;

const numberFormat = new Intl.NumberFormat("en-US");
const count = (value: number) => numberFormat.format(value);

function relative(date: Date | null): string {
  return date === null ? "unknown" : `<t:${Math.floor(date.getTime() / 1_000)}:R>`;
}

function dateAndRelative(date: Date | null): string {
  if (date === null) {
    return "unknown";
  }

  const seconds = Math.floor(date.getTime() / 1_000);
  return `<t:${seconds}:D> (<t:${seconds}:R>)`;
}

const verificationNames = {
  [GuildVerificationLevel.None]: "none",
  [GuildVerificationLevel.Low]: "low",
  [GuildVerificationLevel.Medium]: "medium",
  [GuildVerificationLevel.High]: "high",
  [GuildVerificationLevel.VeryHigh]: "highest",
} as const satisfies Record<GuildVerificationLevel, string>;

const boostTierNames = {
  [GuildPremiumTier.None]: "no level",
  [GuildPremiumTier.Tier1]: "level 1",
  [GuildPremiumTier.Tier2]: "level 2",
  [GuildPremiumTier.Tier3]: "level 3",
} as const satisfies Record<GuildPremiumTier, string>;

function linkRow(
  links: readonly Readonly<{ label: string; url: string }>[],
): ActionRowBuilder<MessageActionRowComponentBuilder> {
  return new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
    ...links.map((link) =>
      new ButtonBuilder().setLabel(link.label).setStyle(ButtonStyle.Link).setURL(link.url),
    ),
  );
}

async function showServer(interaction: ChatInputCommandInteraction<"cached">): Promise<void> {
  const guild = interaction.guild;
  const channels = guild.channels.cache;
  const channelsOf = (type: ChannelType): number =>
    channels.filter((channel) => channel.type === type).size;
  const banner = guild.bannerURL({ size: 1024 }) ?? guild.splashURL({ size: 1024 });
  const blocks: PanelBlock[] = [
    { kind: "separator" },
    {
      content: [
        "### People",
        `**${count(guild.memberCount)}** members · owner <@${guild.ownerId}>`,
        `-# ${count(guild.roles.cache.size - 1)} roles · verification ${verificationNames[guild.verificationLevel]}`,
      ].join("\n"),
      kind: "text",
    },
    { kind: "separator", divider: false },
    {
      content: [
        "### Channels",
        `**${count(channelsOf(ChannelType.GuildText))}** text · **${count(channelsOf(ChannelType.GuildVoice))}** voice · **${count(channelsOf(ChannelType.GuildCategory))}** categories`,
        `-# ${count(channelsOf(ChannelType.GuildForum))} forums · ${count(channelsOf(ChannelType.GuildStageVoice))} stages · ${count(guild.emojis.cache.size)} emojis`,
      ].join("\n"),
      kind: "text",
    },
    { kind: "separator", divider: false },
    {
      content: [
        "### Boosts",
        `**${count(guild.premiumSubscriptionCount ?? 0)}** boosts · ${boostTierNames[guild.premiumTier]}`,
      ].join("\n"),
      kind: "text",
    },
    ...(banner === null ? [] : [{ kind: "gallery", urls: [banner] } as const]),
  ];

  await respondWithPanelEphemerally(interaction, {
    blocks,
    body: [guild.description ?? "", `-# Created ${dateAndRelative(guild.createdAt)}`]
      .filter((line) => line !== "")
      .join("\n"),
    eyebrow: "Info · server",
    footer: `Server id ${guild.id}`,
    thumbnailUrl: guild.iconURL({ size: 256 }),
    title: guild.name,
  });
}

async function showUser(interaction: ChatInputCommandInteraction<"cached">): Promise<void> {
  const chosen = interaction.options.getUser("member") ?? interaction.user;
  // Banners and accent colours only come with a full fetch; the member cache is kept small.
  const [user, member] = await Promise.all([
    chosen.fetch(true).catch(() => chosen),
    interaction.guild.members.fetch(chosen.id).catch(() => null),
  ]);
  const roles =
    member?.roles.cache
      .filter((role) => role.id !== interaction.guildId)
      .sort((left, right) => right.position - left.position)
      .map((role) => `<@&${role.id}>`) ?? [];
  const badges = [
    user.bot ? "🤖 bot" : undefined,
    member?.premiumSince ? `💎 boosting since ${relative(member.premiumSince)}` : undefined,
    member?.isCommunicationDisabled() === true
      ? `⏳ timed out until ${relative(member.communicationDisabledUntil)}`
      : undefined,
    member?.id === interaction.guild.ownerId ? "👑 server owner" : undefined,
  ].filter((badge) => badge !== undefined);
  const banner = user.bannerURL({ size: 1024 });

  await respondWithPanelEphemerally(interaction, {
    blocks: [
      { kind: "separator" },
      {
        content: [
          "### Dates",
          `Joined Discord ${dateAndRelative(user.createdAt)}`,
          `Joined this server ${member === null ? "never" : dateAndRelative(member.joinedAt)}`,
        ].join("\n"),
        kind: "text",
      },
      { kind: "separator", divider: false },
      {
        content: [
          `### Roles · ${count(roles.length)}`,
          roles.length === 0
            ? "-# No roles."
            : `${roles.slice(0, 20).join(" ")}${roles.length > 20 ? ` +${roles.length - 20}` : ""}`,
        ].join("\n"),
        kind: "text",
      },
      ...(banner === null || banner === undefined
        ? []
        : [{ kind: "gallery", urls: [banner] } as const]),
    ],
    body: [
      `<@${user.id}> · \`${user.username}\``,
      ...(badges.length === 0 ? [] : [`-# ${badges.join(" · ")}`]),
    ].join("\n"),
    eyebrow: "Info · member",
    footer: `User id ${user.id}`,
    thumbnailUrl: (member ?? user).displayAvatarURL({ size: 256 }),
    title: member?.displayName ?? user.displayName,
  });
}

const musicLines = {
  connected: "🟢 connected",
  connecting: "🟡 reconnecting",
  "not-configured": "⚪ not set up",
} as const satisfies Record<MusicNodeStatus, string>;

const megabytes = (bytes: number) => `${count(Math.round(bytes / 1_048_576))} MB`;

async function showBot(
  interaction: ChatInputCommandInteraction<"cached">,
  dependencies: InfoCommandDependencies,
): Promise<void> {
  const client = interaction.client;
  const latency = Math.max(0, Math.round(client.ws.ping));
  const [database, entitlement, states] = await Promise.all([
    dependencies.pingDatabase().catch(() => undefined),
    dependencies.entitlements.resolveForGuild(interaction.guildId),
    dependencies.moduleSettings.getStates(interaction.guildId),
  ]);
  const running = states.filter(
    (state) => state.enabled && entitlement.capabilities.has(state.module.id),
  ).length;
  const included = moduleCatalog.filter((module) => entitlement.capabilities.has(module.id)).length;
  const healthy = database !== undefined && latency < 1_000;
  const { build } = dependencies;
  const buildLine = [
    build.tag === undefined ? "local build" : `build \`${build.tag}\``,
    build.commit === undefined ? undefined : `commit \`${build.commit}\``,
    build.builtAt === undefined ? undefined : `built ${relative(build.builtAt)}`,
  ]
    .filter((part) => part !== undefined)
    .join(" · ");
  const memory = process.memoryUsage();

  await respondWithPanelEphemerally(interaction, {
    blocks: [
      { kind: "separator" },
      {
        content: [
          "### Version",
          `**LunaEcho ${build.version}** · ${runtimeModeNames[dependencies.runtimeMode]}`,
          `-# ${buildLine}`,
        ].join("\n"),
        kind: "text",
      },
      { kind: "separator", divider: false },
      {
        content: [
          "### Health",
          `Gateway \`${latency} ms\` · Database ${database === undefined ? "**unreachable**" : `\`${database} ms\``} · Music ${musicLines[dependencies.musicStatus()]}`,
          `-# Up ${formatDuration(process.uptime())} · ${megabytes(memory.rss)} memory · ${count(client.guilds.cache.size)} ${client.guilds.cache.size === 1 ? "server" : "servers"}`,
        ].join("\n"),
        kind: "text",
      },
      { kind: "separator", divider: false },
      {
        content: [
          "### On this server",
          `**${planNames[entitlement.planId]}** plan · **${running}** of ${included} modules on`,
          ...(included < moduleCatalog.length
            ? [`-# ${moduleCatalog.length - included} more come with Custom.`]
            : []),
        ].join("\n"),
        kind: "text",
      },
    ],
    body: healthy ? "✅ Everything is running." : "⚠️ Something needs attention, see Health.",
    eyebrow: "Info · bot",
    footer: `Node.js ${process.version} · discord.js ${discordJsVersion}`,
    rows: [
      linkRow([
        { label: "Dashboard", url: "https://lunaecho.shadowokami.com" },
        { label: "About LunaEcho", url: "https://shadowokami.com/LunaEcho" },
      ]),
    ],
    thumbnailUrl: client.user.displayAvatarURL({ size: 256 }),
    title: client.user.username,
    tone: healthy ? "success" : "warning",
  });
}

export function createInfoCommand(dependencies: InfoCommandDependencies): ChatInputCommand {
  return {
    data: infoCommandData,
    guildOnly: true,

    async execute({ interaction }): Promise<void> {
      if (!interaction.inCachedGuild()) {
        throw new Error("Info command executed outside a cached guild");
      }

      switch (interaction.options.getSubcommand(true)) {
        case "server":
          await showServer(interaction);
          return;
        case "user":
          await showUser(interaction);
          return;
        default:
          await showBot(interaction, dependencies);
      }
    },
  };
}
