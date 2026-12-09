import { toError, type AppLogger } from "@lunaecho/core";
import type { LunaDatabase } from "@lunaecho/db";
import {
  maximumTicketTopicLength,
  TicketService,
  TicketTranscriptService,
  type Ticket,
  type TranscriptMessage as FullTranscriptMessage,
} from "@lunaecho/modules";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  ThreadAutoArchiveDuration,
  type Client,
  type GuildMember,
  type Message,
  type MessageActionRowComponentBuilder,
  type ThreadChannel,
} from "discord.js";

import type { BotModule, ModuleContext } from "../../infrastructure/discord/bot-module.js";
import type {
  ComponentInteractionHandler,
  RoutedComponentInteraction,
} from "../../infrastructure/discord/commands/component-interaction-registry.js";
import { respondWithPanelEphemerally } from "../../infrastructure/discord/commands/interaction-responder.js";
import { createPanel } from "../../infrastructure/discord/components/panel.js";
import { formatTranscript, type TranscriptMessage } from "./ticket-transcript.js";

export const ticketIds = {
  claim: "ticket:claim",
  close: "ticket:close",
  closeForm: "ticket:close-form",
  open: "ticket:open",
  openForm: "ticket:open-form",
} as const;

const topicField = "topic";
const reasonField = "reason";
/** Long tickets are cut here; the transcript says so. */
const maximumTranscriptMessages = 1_000;

function row(...buttons: ButtonBuilder[]): ActionRowBuilder<MessageActionRowComponentBuilder> {
  return new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(buttons);
}

function ticketControls(claimedBy: string | null) {
  return row(
    new ButtonBuilder()
      .setCustomId(ticketIds.claim)
      .setEmoji("🙋")
      .setLabel(claimedBy === null ? "Claim" : "Claimed")
      .setDisabled(claimedBy !== null)
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(ticketIds.close)
      .setEmoji("🔒")
      .setLabel("Close")
      .setStyle(ButtonStyle.Danger),
  );
}

async function collectTranscript(thread: ThreadChannel): Promise<FullTranscriptMessage[]> {
  const collected: Message[] = [];
  let before: string | undefined;

  while (collected.length < maximumTranscriptMessages) {
    const page = await thread.messages.fetch({
      limit: 100,
      ...(before === undefined ? {} : { before }),
    });

    if (page.size === 0) {
      break;
    }

    collected.push(...page.values());
    before = page.last()?.id;
  }

  return collected.reverse().map((message) => ({
    attachments: message.attachments.map((attachment) => ({
      contentType: attachment.contentType,
      name: attachment.name,
      url: attachment.url,
    })),
    authorId: message.author.id,
    authorName: message.member?.displayName ?? message.author.displayName,
    bot: message.author.bot,
    content: message.content,
    createdAt: message.createdAt,
  }));
}

/** The text file posted to the transcript channel lists attachments by link. */
function toTextTranscript(messages: readonly FullTranscriptMessage[]): TranscriptMessage[] {
  return messages.map((message) => ({
    ...message,
    attachments: message.attachments.map((attachment) => attachment.url),
  }));
}

class TicketHandler implements ComponentInteractionHandler {
  public readonly customIdPrefix = "ticket:";
  public readonly requiredCapability = "tickets";

  public constructor(
    private readonly tickets: TicketService,
    private readonly client: Client,
    private readonly logger: AppLogger,
    private readonly transcripts: TicketTranscriptService,
    /** How many full transcripts the plan keeps per server: 0 none, null no limit. */
    private readonly transcriptLimit: (guildId: string) => Promise<number | null>,
  ) {}

  public async handle(interaction: RoutedComponentInteraction): Promise<void> {
    if (!interaction.inCachedGuild()) {
      return;
    }

    switch (interaction.customId) {
      case ticketIds.open:
        if (interaction.isModalSubmit()) {
          return;
        }

        await interaction.showModal(
          new ModalBuilder()
            .setCustomId(ticketIds.openForm)
            .setTitle("Open a ticket")
            .addLabelComponents(
              new LabelBuilder()
                .setLabel("How can the team help?")
                .setTextInputComponent(
                  new TextInputBuilder()
                    .setCustomId(topicField)
                    .setStyle(TextInputStyle.Paragraph)
                    .setMaxLength(maximumTicketTopicLength)
                    .setRequired(true),
                ),
            ),
        );
        return;
      case ticketIds.openForm:
        if (interaction.isModalSubmit()) {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          await this.open(
            interaction.member,
            interaction.fields.getTextInputValue(topicField),
            (options) => respondWithPanelEphemerally(interaction, options),
          );
        }
        return;
      default:
        break;
    }

    const thread = interaction.channel;
    const ticket =
      thread?.isThread() === true ? await this.tickets.findByThread(thread.id) : undefined;

    if (thread?.isThread() !== true || ticket === undefined || ticket.status === "closed") {
      await respondWithPanelEphemerally(interaction, {
        body: "This ticket is already closed.",
        eyebrow: "Support",
        title: "Ticket closed",
        tone: "neutral",
      });
      return;
    }

    const isStaff = await this.isStaff(interaction.member, thread);

    if (interaction.customId === ticketIds.claim) {
      if (!isStaff) {
        await respondWithPanelEphemerally(interaction, {
          body: "Only the server team can claim tickets.",
          eyebrow: "Support",
          title: "Not allowed",
          tone: "danger",
        });
        return;
      }

      if (!(await this.tickets.claim(ticket.id, interaction.user.id))) {
        await respondWithPanelEphemerally(interaction, {
          body: "Someone else claimed this ticket first.",
          eyebrow: "Support",
          title: "Already claimed",
          tone: "warning",
        });
        return;
      }

      if (interaction.isButton()) {
        await interaction.update({ components: this.openingPanel(ticket, interaction.user.id) });
      }

      await thread.send({
        allowedMentions: { parse: [] },
        components: [
          createPanel({
            body: `<@${interaction.user.id}> takes care of this ticket.`,
            eyebrow: "Support",
            title: "Claimed",
            tone: "info",
          }),
        ],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }

    if (!isStaff && interaction.user.id !== ticket.openerId) {
      await respondWithPanelEphemerally(interaction, {
        body: "Only the opener and the server team can close this ticket.",
        eyebrow: "Support",
        title: "Not allowed",
        tone: "danger",
      });
      return;
    }

    if (interaction.customId === ticketIds.close && !interaction.isModalSubmit()) {
      await interaction.showModal(
        new ModalBuilder()
          .setCustomId(ticketIds.closeForm)
          .setTitle(`Close ticket #${ticket.number}`)
          .addLabelComponents(
            new LabelBuilder()
              .setLabel("Reason (optional)")
              .setTextInputComponent(
                new TextInputBuilder()
                  .setCustomId(reasonField)
                  .setStyle(TextInputStyle.Short)
                  .setMaxLength(200)
                  .setRequired(false),
              ),
          ),
      );
      return;
    }

    if (interaction.customId === ticketIds.closeForm && interaction.isModalSubmit()) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const closed = await this.tickets.close(
        ticket.id,
        interaction.user.id,
        interaction.fields.getTextInputValue(reasonField),
      );

      if (closed === undefined) {
        await respondWithPanelEphemerally(interaction, {
          body: "This ticket was closed already.",
          eyebrow: "Support",
          title: "Ticket closed",
          tone: "neutral",
        });
        return;
      }

      await respondWithPanelEphemerally(interaction, {
        body: "The ticket is closed and archived.",
        eyebrow: "Support",
        title: "Closed",
        tone: "success",
      });
      await this.finish(closed, thread);
    }
  }

  private openingPanel(ticket: Ticket, claimedBy: string | null) {
    return [
      createPanel({
        body: [
          `<@${ticket.openerId}> opened this ticket.`,
          "",
          `**Topic**\n${ticket.topic}`,
          "",
          "The team will answer here. Only you, the team, and people added to this thread can see it.",
        ].join("\n"),
        footer: claimedBy === null ? "Not claimed yet" : `Claimed by <@${claimedBy}>`,
        rows: [ticketControls(claimedBy)],
        eyebrow: "Support",
        title: `Ticket #${ticket.number}`,
      }),
    ];
  }

  private async isStaff(member: GuildMember, thread: ThreadChannel): Promise<boolean> {
    const settings = await this.tickets.getSettings(member.guild.id);
    return (
      settings.staffRoleIds.some((roleId) => member.roles.cache.has(roleId)) ||
      thread.permissionsFor(member).has(PermissionFlagsBits.ManageThreads)
    );
  }

  private async open(
    member: GuildMember,
    topic: string,
    respond: (options: Parameters<typeof respondWithPanelEphemerally>[1]) => Promise<void>,
  ): Promise<void> {
    const result = await this.tickets.open({
      guildId: member.guild.id,
      openerId: member.id,
      topic,
    });

    if (result.kind === "too-many") {
      await respond({
        body: `You already have an open ticket: ${result.open.map((ticket) => (ticket.threadId === null ? `#${ticket.number}` : `<#${ticket.threadId}>`)).join(", ")}`,
        eyebrow: "Support",
        title: "Ticket already open",
        tone: "warning",
      });
      return;
    }

    if (result.kind !== "opened") {
      await respond({
        body:
          result.kind === "invalid-topic"
            ? "Please describe what you need."
            : "Tickets are not set up on this server.",
        eyebrow: "Support",
        title: "Could not open a ticket",
        tone: "danger",
      });
      return;
    }

    const settings = await this.tickets.getSettings(member.guild.id);
    const parent =
      settings.panelChannelId === null
        ? undefined
        : this.client.channels.cache.get(settings.panelChannelId);
    let thread: ThreadChannel;

    try {
      if (parent?.type !== ChannelType.GuildText) {
        throw new Error("The ticket channel is not a text channel");
      }

      thread = await parent.threads.create({
        autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
        invitable: false,
        name: `ticket-${result.ticket.number}-${member.user.username}`.slice(0, 100),
        reason: `Ticket #${result.ticket.number}`,
        type: ChannelType.PrivateThread,
      });
    } catch (error) {
      await this.tickets.discard(result.ticket.id);
      this.logger.warn(
        { err: toError(error), guildId: member.guild.id },
        "Could not create a ticket thread",
      );
      await respond({
        body: "LunaEcho could not create the ticket thread. The server team must allow LunaEcho to create private threads in the ticket channel.",
        eyebrow: "Support",
        title: "Could not open a ticket",
        tone: "danger",
      });
      return;
    }

    await this.tickets.attachThread(result.ticket.id, thread.id);
    await thread.members.add(member.id);
    // Mentioning the opener and the staff roles adds them to the private thread.
    await thread.send({
      allowedMentions: { roles: [...settings.staffRoleIds], users: [member.id] },
      components: [
        ...this.openingPanel(result.ticket, null),
        ...(settings.staffRoleIds.length === 0
          ? []
          : [
              createPanel({
                body: settings.staffRoleIds.map((roleId) => `<@&${roleId}>`).join(" "),
                eyebrow: "Support",
                title: "Team",
                tone: "neutral",
              }),
            ]),
      ],
      flags: MessageFlags.IsComponentsV2,
    });
    await respond({
      body: `Your ticket is open: <#${thread.id}>`,
      eyebrow: "Support",
      title: "Ticket opened",
      tone: "success",
    });
  }

  /** Posts the transcript, then locks and archives the thread so it stays readable for staff. */
  private async finish(ticket: Ticket, thread: ThreadChannel): Promise<void> {
    await thread.send({
      allowedMentions: { parse: [] },
      components: [
        createPanel({
          body: `Closed by <@${ticket.closedBy ?? ""}>${ticket.closeReason === null ? "" : `\n**Reason:** ${ticket.closeReason}`}`,
          eyebrow: "Support",
          title: "Ticket closed",
          tone: "neutral",
        }),
      ],
      flags: MessageFlags.IsComponentsV2,
    });

    try {
      const settings = await this.tickets.getSettings(ticket.guildId);
      const limit = await this.transcriptLimit(ticket.guildId);
      const channel =
        settings.transcriptChannelId === null
          ? undefined
          : this.client.channels.cache.get(settings.transcriptChannelId);
      const target = channel?.isSendable() === true ? channel : undefined;

      // Reading up to 1,000 messages is the expensive part, so it only happens when needed.
      if (target !== undefined || limit !== 0) {
        const messages = await collectTranscript(thread);

        if (limit !== 0) {
          await this.transcripts.save(
            {
              closeReason: ticket.closeReason,
              closedAt: new Date(),
              closedBy: ticket.closedBy,
              guildId: ticket.guildId,
              messages,
              openedAt: ticket.createdAt,
              openerId: ticket.openerId,
              ticketId: ticket.id,
              ticketNumber: ticket.number,
              topic: ticket.topic,
            },
            limit,
          );
        }

        if (target !== undefined) {
          await target.send({
            allowedMentions: { parse: [] },
            content: [
              `**Ticket #${ticket.number}** closed by <@${ticket.closedBy ?? ""}>`,
              `Opened by <@${ticket.openerId}> · ${messages.length} messages · <#${thread.id}>`,
              ...(ticket.closeReason === null ? [] : [`Reason: ${ticket.closeReason}`]),
            ].join("\n"),
            files: [
              new AttachmentBuilder(
                Buffer.from(
                  formatTranscript(ticket, thread.guild.name, toTextTranscript(messages)),
                  "utf8",
                ),
                { name: `ticket-${ticket.number}.txt` },
              ),
            ],
          });
        }
      }
    } catch (error) {
      this.logger.warn(
        { err: toError(error), guildId: ticket.guildId },
        "Could not save or post a ticket transcript",
      );
    }

    await thread.edit({ archived: true, locked: true, reason: `Ticket #${ticket.number} closed` });
  }
}

export function createTicketsModule(context: ModuleContext, database: LunaDatabase): BotModule {
  const logger = context.logger.child({ component: "tickets" });
  const tickets = new TicketService(database);

  return {
    components: [
      new TicketHandler(
        tickets,
        context.client,
        logger,
        new TicketTranscriptService(database),
        (guildId) => context.entitlements.getQuota(guildId, "stored-ticket-transcripts-per-guild"),
      ),
    ],
    invalidate: (guildId) => {
      tickets.invalidate(guildId);
    },
    name: "tickets",
    tasks: {
      "post-ticket-panel": async (task) => {
        tickets.invalidate(task.guildId);
        const settings = await tickets.getSettings(task.guildId);
        const channel =
          settings.panelChannelId === null
            ? undefined
            : context.client.channels.cache.get(settings.panelChannelId);

        if (channel?.type !== ChannelType.GuildText) {
          logger.warn({ guildId: task.guildId }, "Ticket channel is missing or not a text channel");
          return;
        }

        if (settings.panelMessageId !== null) {
          await channel.messages.delete(settings.panelMessageId).catch(() => undefined);
        }

        const message = await channel.send({
          allowedMentions: { parse: [] },
          components: [
            createPanel({
              body:
                settings.panelText ??
                "Need help from the team? Open a ticket and describe your request.",
              rows: [
                row(
                  new ButtonBuilder()
                    .setCustomId(ticketIds.open)
                    .setEmoji("🎫")
                    .setLabel("Open ticket")
                    .setStyle(ButtonStyle.Primary),
                ),
              ],
              eyebrow: "Support",
              title: settings.panelTitle ?? "Support",
            }),
          ],
          flags: MessageFlags.IsComponentsV2,
        });
        await tickets.setPanelMessage(task.guildId, message.id);
      },
    },
  };
}
