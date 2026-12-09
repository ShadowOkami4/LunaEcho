import { toError, type AppLogger } from "@lunaecho/core";
import type { LunaDatabase } from "@lunaecho/db";
import { GiveawayService, type BotTask, type Giveaway } from "@lunaecho/modules";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  type Client,
  type Guild,
  type MessageActionRowComponentBuilder,
} from "discord.js";

import type { BotModule, ModuleContext } from "../../infrastructure/discord/bot-module.js";
import type {
  ComponentInteractionHandler,
  RoutedComponentInteraction,
} from "../../infrastructure/discord/commands/component-interaction-registry.js";
import { respondWithPanelEphemerally } from "../../infrastructure/discord/commands/interaction-responder.js";
import { createPanel } from "../../infrastructure/discord/components/panel.js";

export const giveawayPrefix = "giveaway:";
const endCheckMilliseconds = 15_000;

function mentions(userIds: readonly string[]): string {
  return userIds.map((userId) => `<@${userId}>`).join(", ");
}

/** The giveaway's message: running with a join button, or finished with its winners. */
export function createGiveawayMessage(giveaway: Giveaway, entries: number) {
  const ends = Math.floor(giveaway.endsAt.getTime() / 1_000);
  const lines = [
    ...(giveaway.description.length === 0 ? [] : [giveaway.description, ""]),
    giveaway.status === "running"
      ? `Ends <t:${ends}:R> (<t:${ends}:f>)`
      : giveaway.status === "cancelled"
        ? "This giveaway was cancelled."
        : giveaway.winnerIds.length === 0
          ? "Ended without entries."
          : `**Winner${giveaway.winnerIds.length === 1 ? "" : "s"}:** ${mentions(giveaway.winnerIds)}`,
    `${giveaway.winnerCount} winner${giveaway.winnerCount === 1 ? "" : "s"} · ${entries} entr${entries === 1 ? "y" : "ies"} · hosted by <@${giveaway.hostId}>`,
    ...(giveaway.requiredRoleId === null ? [] : [`Only for <@&${giveaway.requiredRoleId}>`]),
  ];
  const rows =
    giveaway.status === "running"
      ? [
          new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
            new ButtonBuilder()
              .setCustomId(`${giveawayPrefix}join:${giveaway.id}`)
              .setEmoji("🎉")
              .setLabel("Join")
              .setStyle(ButtonStyle.Primary),
          ),
        ]
      : [];

  return {
    allowedMentions: { parse: [] },
    components: [
      createPanel({
        body: lines.join("\n"),
        rows,
        eyebrow: "Giveaway",
        title: `🎁 ${giveaway.prize}`,
        tone: giveaway.status === "running" ? "info" : "neutral",
      }),
    ],
    flags: MessageFlags.IsComponentsV2,
  } as const;
}

class GiveawayJoinHandler implements ComponentInteractionHandler {
  public readonly customIdPrefix = giveawayPrefix;
  public readonly requiredCapability = "giveaways";

  public constructor(private readonly service: GiveawayService) {}

  public async handle(interaction: RoutedComponentInteraction): Promise<void> {
    if (!interaction.inCachedGuild() || !interaction.isButton()) {
      return;
    }

    const id = Number(interaction.customId.slice(`${giveawayPrefix}join:`.length));
    const giveaway = await this.service.get(interaction.guildId, id);

    if (
      giveaway?.status === "running" &&
      giveaway.requiredRoleId !== null &&
      !interaction.member.roles.cache.has(giveaway.requiredRoleId)
    ) {
      await respondWithPanelEphemerally(interaction, {
        body: `This giveaway is only for <@&${giveaway.requiredRoleId}>.`,
        eyebrow: "Giveaway",
        title: "Not eligible",
        tone: "warning",
      });
      return;
    }

    const result = await this.service.toggleEntry(interaction.guildId, id, interaction.user.id);
    const entries =
      result === "entered" || result === "left" ? await this.service.countEntries(id) : 0;
    const panels = {
      closed: { body: "This giveaway has ended.", title: "Too late", tone: "warning" },
      entered: {
        body: `Good luck! ${entries} entr${entries === 1 ? "y" : "ies"} so far. Click again to leave.`,
        eyebrow: "Giveaway",
        title: "You're in",
        tone: "success",
      },
      left: { body: "You left the giveaway.", title: "Entry removed", tone: "neutral" },
      missing: { body: "This giveaway no longer exists.", title: "Not available", tone: "warning" },
    } as const;
    await respondWithPanelEphemerally(interaction, panels[result]);
  }
}

/** Ends due giveaways and carries out what the dashboard queued. */
export class GiveawayRunner {
  public constructor(
    private readonly service: GiveawayService,
    private readonly client: Client,
    private readonly moduleRuns: (guildId: string) => Promise<boolean>,
    private readonly logger: AppLogger,
  ) {}

  public async endDue(): Promise<void> {
    for (const giveaway of await this.service.listDue()) {
      // A server that lost Custom keeps its giveaways until the module may run again.
      if (await this.moduleRuns(giveaway.guildId)) {
        await this.finish(giveaway.guildId, giveaway.id).catch((error: unknown) => {
          this.logger.warn(
            { err: toError(error), giveawayId: giveaway.id },
            "Ending a giveaway failed",
          );
        });
      }
    }
  }

  public async post(task: BotTask): Promise<void> {
    const giveaway = await this.service.get(task.guildId, Number(task.payload["giveawayId"]));

    if (giveaway?.status !== "running") {
      return;
    }

    const channel = this.client.channels.cache.get(giveaway.channelId);

    if (channel?.isSendable() !== true) {
      this.logger.warn({ giveawayId: giveaway.id }, "Giveaway channel is unavailable");
      return;
    }

    const message = await channel.send(createGiveawayMessage(giveaway, 0));
    await this.service.setMessage(giveaway.id, message.id);
  }

  public async finish(guildId: string, id: number): Promise<void> {
    const ended = await this.service.end(guildId, id, (userIds) =>
      this.stillMembers(guildId, userIds),
    );

    if (ended !== undefined) {
      await this.refreshMessage(ended);
      await this.announce(ended, ended.winnerIds, false);
    }
  }

  public async reroll(guildId: string, id: number): Promise<void> {
    const rerolled = await this.service.reroll(guildId, id, (userIds) =>
      this.stillMembers(guildId, userIds),
    );

    if (rerolled !== undefined) {
      const full = await this.service.get(guildId, id);

      if (full !== undefined) {
        await this.refreshMessage(full);
      }

      await this.announce(rerolled, rerolled.winnerIds, true);
    }
  }

  public async refresh(guildId: string, id: number): Promise<void> {
    const giveaway = await this.service.get(guildId, id);

    if (giveaway !== undefined) {
      await this.refreshMessage(giveaway);
    }
  }

  private async refreshMessage(giveaway: Giveaway): Promise<void> {
    const channel = this.client.channels.cache.get(giveaway.channelId);

    if (giveaway.messageId === null || channel?.isSendable() !== true || !("messages" in channel)) {
      return;
    }

    await channel.messages
      .edit(giveaway.messageId, {
        components: createGiveawayMessage(giveaway, await this.service.countEntries(giveaway.id))
          .components,
      })
      .catch((error: unknown) => {
        this.logger.debug(
          { err: toError(error), giveawayId: giveaway.id },
          "Giveaway message is gone",
        );
      });
  }

  private async announce(giveaway: Giveaway, winnerIds: readonly string[], reroll: boolean) {
    const channel = this.client.channels.cache.get(giveaway.channelId);

    if (channel?.isSendable() !== true) {
      return;
    }

    await channel.send({
      allowedMentions: { users: [...winnerIds] },
      content:
        winnerIds.length === 0
          ? `Nobody could win **${giveaway.prize}**${reroll ? " in the reroll" : ""}.`
          : `🎉 ${reroll ? "New winner" : "Congratulations"}${winnerIds.length === 1 ? "" : "s"} ${mentions(winnerIds)}! You won **${giveaway.prize}**.`,
      ...(giveaway.messageId === null
        ? {}
        : { reply: { failIfNotExists: false, messageReference: giveaway.messageId } }),
    });
  }

  /** Members who left the server cannot win. Unknown members are fetched in one request. */
  private async stillMembers(guildId: string, userIds: readonly string[]): Promise<string[]> {
    const guild: Guild | undefined = this.client.guilds.cache.get(guildId);

    if (guild === undefined || userIds.length === 0) {
      return [...userIds];
    }

    const present = new Set<string>();

    for (let start = 0; start < userIds.length; start += 100) {
      const batch = userIds.slice(start, start + 100);
      const members = await guild.members.fetch({ user: batch }).catch(() => undefined);

      if (members === undefined) {
        // Without the members intent the check is skipped rather than excluding everyone.
        batch.forEach((userId) => present.add(userId));
        continue;
      }

      members.forEach((_, userId) => present.add(userId));
    }

    return userIds.filter((userId) => present.has(userId));
  }
}

export function createGiveawaysModule(context: ModuleContext, database: LunaDatabase): BotModule {
  const service = new GiveawayService(database);
  const runner = new GiveawayRunner(
    service,
    context.client,
    (guildId) => context.moduleRuns(guildId, "giveaways"),
    context.logger.child({ component: "giveaways" }),
  );
  const giveawayId = (task: BotTask) => Number(task.payload["giveawayId"]);

  return {
    components: [new GiveawayJoinHandler(service)],
    jobs: [
      {
        intervalMilliseconds: endCheckMilliseconds,
        name: "giveaways.end-due",
        run: () => runner.endDue(),
        runOnStart: true,
      },
    ],
    name: "giveaways",
    tasks: {
      "cancel-giveaway": (task) => runner.refresh(task.guildId, giveawayId(task)),
      "end-giveaway": (task) => runner.finish(task.guildId, giveawayId(task)),
      "post-giveaway": (task) => runner.post(task),
      "reroll-giveaway": (task) => runner.reroll(task.guildId, giveawayId(task)),
    },
  };
}
