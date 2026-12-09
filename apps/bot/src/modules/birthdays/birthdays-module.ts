import { toError, type AppLogger } from "@lunaecho/core";
import type { LunaDatabase } from "@lunaecho/db";
import {
  BirthdayInputError,
  BirthdayService,
  renderBirthdayMessage,
  type BirthdayCelebration,
} from "@lunaecho/modules";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type Client,
  type MessageActionRowComponentBuilder,
} from "discord.js";

import {
  listen,
  type BotModule,
  type ModuleContext,
} from "../../infrastructure/discord/bot-module.js";
import type {
  ComponentInteractionHandler,
  RoutedComponentInteraction,
} from "../../infrastructure/discord/commands/component-interaction-registry.js";
import { respondWithPanelEphemerally } from "../../infrastructure/discord/commands/interaction-responder.js";
import { createPanel } from "../../infrastructure/discord/components/panel.js";

export const birthdayIds = {
  form: "birthday:form",
  remove: "birthday:remove",
  set: "birthday:set",
} as const;
const monthField = "month";
const dayField = "day";
const checkMilliseconds = 5 * 60_000;

export const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export function formatBirthday(month: number, day: number): string {
  return `${day} ${monthNames[month - 1] ?? "?"}`;
}

/** The panel members use to save or remove their birthday. */
export function createBirthdayPanel() {
  return {
    allowedMentions: { parse: [] },
    components: [
      createPanel({
        body: "Save your birthday and the server celebrates with you on the day. Only the day and month are kept, never your age.",
        rows: [
          new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
            new ButtonBuilder()
              .setCustomId(birthdayIds.set)
              .setEmoji("🎂")
              .setLabel("Set my birthday")
              .setStyle(ButtonStyle.Primary),
            new ButtonBuilder()
              .setCustomId(birthdayIds.remove)
              .setLabel("Remove")
              .setStyle(ButtonStyle.Secondary),
          ),
        ],
        eyebrow: "Birthdays",
        title: "Birthdays",
      }),
    ],
    flags: MessageFlags.IsComponentsV2,
  } as const;
}

class BirthdayPanelHandler implements ComponentInteractionHandler {
  public readonly customIdPrefix = "birthday:";
  public readonly requiredCapability = "birthdays";

  public constructor(
    private readonly service: BirthdayService,
    private readonly takeRole: (guildId: string, userId: string, roleId: string) => Promise<void>,
  ) {}

  public async handle(interaction: RoutedComponentInteraction): Promise<void> {
    if (!interaction.inCachedGuild()) {
      return;
    }

    const { guildId } = interaction;
    const userId = interaction.user.id;

    if (interaction.customId === birthdayIds.set && interaction.isButton()) {
      const saved = await this.service.get(guildId, userId);
      await interaction.showModal(
        new ModalBuilder()
          .setCustomId(birthdayIds.form)
          .setTitle("Your birthday")
          .addLabelComponents(
            new LabelBuilder().setLabel("Month").setStringSelectMenuComponent(
              new StringSelectMenuBuilder().setCustomId(monthField).addOptions(
                monthNames.map((name, index) => ({
                  default: saved?.month === index + 1,
                  label: name,
                  value: String(index + 1),
                })),
              ),
            ),
            new LabelBuilder().setLabel("Day").setTextInputComponent(
              new TextInputBuilder()
                .setCustomId(dayField)
                .setStyle(TextInputStyle.Short)
                .setMinLength(1)
                .setMaxLength(2)
                .setPlaceholder("1-31")
                .setValue(saved === undefined ? "" : String(saved.day)),
            ),
          ),
      );
      return;
    }

    if (interaction.customId === birthdayIds.form && interaction.isModalSubmit()) {
      const month = Number(interaction.fields.getStringSelectValues(monthField)[0]);
      const day = Number(interaction.fields.getTextInputValue(dayField).trim());

      try {
        await this.service.set(guildId, userId, month, day);
      } catch (error) {
        if (!(error instanceof BirthdayInputError)) {
          throw error;
        }

        await respondWithPanelEphemerally(interaction, {
          body: error.message,
          eyebrow: "Birthdays",
          title: "Not saved",
          tone: "warning",
        });
        return;
      }

      await respondWithPanelEphemerally(interaction, {
        body: `Saved: **${formatBirthday(month, day)}**. Change or remove it here anytime.`,
        eyebrow: "Birthdays",
        title: "Birthday saved",
        tone: "success",
      });
      return;
    }

    if (interaction.customId === birthdayIds.remove && interaction.isButton()) {
      const removed = await this.service.remove(guildId, userId);

      if (removed?.grantedRoleId != null) {
        await this.takeRole(guildId, userId, removed.grantedRoleId);
      }

      await respondWithPanelEphemerally(interaction, {
        body:
          removed === undefined
            ? "You had no birthday saved here."
            : "Your birthday is removed from this server.",
        eyebrow: "Birthdays",
        title: "Birthday removed",
        tone: "neutral",
      });
    }
  }
}

/** Announces birthdays as they start in each server and takes the role back a day later. */
export class BirthdayCelebrator {
  public constructor(
    private readonly service: BirthdayService,
    private readonly client: Client,
    private readonly moduleRuns: (guildId: string) => Promise<boolean>,
    private readonly logger: AppLogger,
  ) {}

  public async run(): Promise<void> {
    const guildIds: string[] = [];

    for (const guildId of await this.service.configuredGuildIds()) {
      if (this.client.guilds.cache.has(guildId) && (await this.moduleRuns(guildId))) {
        guildIds.push(guildId);
      }
    }

    for (const celebration of await this.service.takeDue(guildIds)) {
      await this.celebrate(celebration).catch((error: unknown) => {
        this.logger.warn(
          { err: toError(error), guildId: celebration.guildId },
          "Celebrating birthdays failed",
        );
      });
    }

    for (const expired of await this.service.takeExpiredRoles()) {
      await this.takeRole(expired.guildId, expired.userId, expired.roleId);
    }
  }

  public async takeRole(guildId: string, userId: string, roleId: string): Promise<void> {
    await this.client.guilds.cache
      .get(guildId)
      ?.members.removeRole({ reason: "Birthday is over", role: roleId, user: userId })
      .catch((error: unknown) => {
        this.logger.debug({ err: toError(error), guildId }, "Could not take a birthday role back");
      });
  }

  private async celebrate({ guildId, settings, userIds }: BirthdayCelebration): Promise<void> {
    const guild = this.client.guilds.cache.get(guildId);

    if (guild === undefined) {
      return;
    }

    // Members who left are not announced; without the members intent everyone is kept.
    const members = await guild.members.fetch({ user: [...userIds] }).catch(() => undefined);
    const present = members === undefined ? userIds : userIds.filter((id) => members.has(id));

    if (present.length === 0) {
      return;
    }

    if (settings.roleId !== null) {
      for (const userId of present) {
        await guild.members
          .addRole({ reason: "Birthday", role: settings.roleId, user: userId })
          .catch((error: unknown) => {
            this.logger.warn({ err: toError(error), guildId }, "Could not give the birthday role");
          });
      }
    }

    const channel =
      settings.channelId === null ? undefined : this.client.channels.cache.get(settings.channelId);

    if (channel?.isSendable() === true) {
      await channel.send({
        allowedMentions: { users: [...present] },
        content: renderBirthdayMessage(settings.message, present),
      });
    }
  }
}

export function createBirthdaysModule(context: ModuleContext, database: LunaDatabase): BotModule {
  const service = new BirthdayService(database);
  const logger = context.logger.child({ component: "birthdays" });
  const celebrator = new BirthdayCelebrator(
    service,
    context.client,
    (guildId) => context.moduleRuns(guildId, "birthdays"),
    logger,
  );

  return {
    components: [
      new BirthdayPanelHandler(service, (guildId, userId, roleId) =>
        celebrator.takeRole(guildId, userId, roleId),
      ),
    ],
    invalidate: (guildId) => {
      service.invalidate(guildId);
    },
    jobs: [
      {
        intervalMilliseconds: checkMilliseconds,
        name: "birthdays.celebrate",
        run: () => celebrator.run(),
        runOnStart: true,
      },
    ],
    listeners: [
      // A member who leaves takes their birthday with them.
      listen("guildMemberRemove", "birthdays.member-leave", async (member) => {
        await service.remove(member.guild.id, member.id);
      }),
    ],
    name: "birthdays",
    tasks: {
      "post-birthday-panel": async (task) => {
        service.invalidate(task.guildId);
        const settings = await service.getSettings(task.guildId);
        const channel =
          settings.panelChannelId === null
            ? undefined
            : context.client.channels.cache.get(settings.panelChannelId);

        if (channel?.type !== ChannelType.GuildText) {
          logger.warn({ guildId: task.guildId }, "Birthday panel channel is missing");
          return;
        }

        if (settings.panelMessageId !== null) {
          await channel.messages.delete(settings.panelMessageId).catch(() => undefined);
        }

        const message = await channel.send(createBirthdayPanel());
        await service.setPanelMessage(task.guildId, message.id);
      },
    },
  };
}
