import { KeyedMutex, toError, type AppLogger } from "@lunaecho/core";
import type { LunaDatabase } from "@lunaecho/db";
import {
  decideStarboard,
  isStarboardEmoji,
  StarboardService,
  type StarboardSettings,
} from "@lunaecho/modules";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  TextDisplayBuilder,
  type Client,
  type Message,
  type MessageCreateOptions,
  type PartialMessage,
} from "discord.js";

import {
  listen,
  type BotModule,
  type ModuleContext,
} from "../../infrastructure/discord/bot-module.js";

const starboardAccent = 0xffc94d;
/** Discord shows at most ten items per gallery; four keep the copy compact. */
const maximumImages = 4;
const maximumQuoteLength = 1_500;

export type StarboardCopy = Readonly<{
  attachments: readonly Readonly<{ contentType: string | null; url: string }>[];
  authorId: string;
  channelId: string;
  content: string;
  emoji: string;
  stars: number;
  url: string;
}>;

/** The repost: who wrote it, where, the text, its pictures, and a link back. */
export function createStarboardMessage(copy: StarboardCopy) {
  const quote =
    copy.content.length === 0
      ? ""
      : `\n\n${
          copy.content.length > maximumQuoteLength
            ? `${copy.content.slice(0, maximumQuoteLength)}…`
            : copy.content
        }`;
  const container = new ContainerBuilder()
    .setAccentColor(starboardAccent)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `${copy.emoji} **${copy.stars}** · <@${copy.authorId}> in <#${copy.channelId}>${quote}`,
      ),
    );
  const images = copy.attachments
    .filter((attachment) => attachment.contentType?.startsWith("image/") === true)
    .slice(0, maximumImages);

  if (images.length > 0) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        images.map((image) => new MediaGalleryItemBuilder().setURL(image.url)),
      ),
    );
  }

  container.addActionRowComponents(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(copy.url).setLabel("Jump to message"),
    ),
  );

  return {
    allowedMentions: { parse: [] },
    components: [container],
    flags: MessageFlags.IsComponentsV2,
  } as const satisfies MessageCreateOptions;
}

/** Keeps each server's starboard in step with the stars on its messages. */
export class StarboardKeeper {
  private readonly locks = new KeyedMutex<string>();

  public constructor(
    private readonly service: StarboardService,
    private readonly client: Client,
    private readonly moduleRuns: (guildId: string) => Promise<boolean>,
    private readonly logger: AppLogger,
  ) {}

  /** Recounts a message's stars after a reaction changed. */
  public refresh(message: Message | PartialMessage): Promise<void> {
    const { guildId } = message;

    if (guildId === null) {
      return Promise.resolve();
    }

    // One server at a time, so a burst of stars cannot post the same message twice.
    return this.locks.run(guildId, () => this.refreshLocked(guildId, message));
  }

  /** Removes the copy when the original goes, and forgets copies deleted by hand. */
  public onMessageDelete(message: Message | PartialMessage): Promise<void> {
    const { guildId } = message;

    if (guildId === null) {
      return Promise.resolve();
    }

    return this.locks.run(guildId, async () => {
      const post = await this.service.findPost(guildId, message.id);

      if (post === undefined) {
        await this.service.forgetStarboardMessage(guildId, message.id);
        return;
      }

      await this.deleteCopy(post.starboardChannelId, post.starboardMessageId);
      await this.service.deletePost(guildId, message.id);
    });
  }

  private async refreshLocked(guildId: string, partial: Message | PartialMessage): Promise<void> {
    const settings = await this.service.get(guildId);

    if (
      settings.channelId === null ||
      partial.channelId === settings.channelId ||
      settings.ignoredChannelIds.includes(partial.channelId) ||
      !(await this.moduleRuns(guildId))
    ) {
      return;
    }

    const message = partial.partial ? await partial.fetch().catch(() => undefined) : partial;

    if (message?.inGuild() !== true) {
      return;
    }

    const starboard = this.client.channels.cache.get(settings.channelId);

    if (starboard === undefined || !starboard.isSendable() || starboard.isDMBased()) {
      this.logger.debug({ guildId }, "Starboard channel is unavailable");
      return;
    }

    // Messages from age-restricted channels only go to an age-restricted starboard.
    const sourceNsfw = "nsfw" in message.channel && message.channel.nsfw;
    const starboardNsfw = "nsfw" in starboard && starboard.nsfw;
    const { display, stars } =
      sourceNsfw && !starboardNsfw
        ? { display: "", stars: 0 }
        : await this.count(message, settings);
    const post = await this.service.findPost(guildId, message.id);
    const decision = decideStarboard(stars, settings.threshold, post !== undefined);

    if (decision === "none") {
      return;
    }

    if (decision === "remove" && post !== undefined) {
      await this.deleteCopy(post.starboardChannelId, post.starboardMessageId);
      await this.service.deletePost(guildId, message.id);
      return;
    }

    const copy = createStarboardMessage({
      attachments: [...message.attachments.values()].map((attachment) => ({
        contentType: attachment.contentType,
        url: attachment.url,
      })),
      authorId: message.author.id,
      channelId: message.channelId,
      content: message.content,
      emoji: display,
      stars,
      url: message.url,
    });

    if (decision === "update" && post !== undefined) {
      if (post.stars === stars) {
        return;
      }

      const edited = await this.fetchSendable(post.starboardChannelId)
        ?.messages.edit(post.starboardMessageId, { components: copy.components })
        .then(() => true)
        .catch(() => false);

      if (edited === true) {
        await this.service.setStars(guildId, message.id, stars);
        return;
      }
      // The copy is gone or the starboard moved: post it again below.
    }

    const sent = await starboard.send(copy);
    await this.service.savePost({
      authorId: message.author.id,
      guildId,
      sourceChannelId: message.channelId,
      sourceMessageId: message.id,
      starboardChannelId: starboard.id,
      starboardMessageId: sent.id,
      stars,
    });
  }

  /** Stars on a message; without self-starring the author's own star is not counted. */
  private async count(
    message: Message<true>,
    settings: StarboardSettings,
  ): Promise<Readonly<{ display: string; stars: number }>> {
    const reaction = message.reactions.cache.find((candidate) =>
      isStarboardEmoji(settings.emoji, candidate.emoji),
    );
    const display = reaction?.emoji.toString() ?? settings.emoji;

    if (reaction === undefined || reaction.count === 0) {
      return { display, stars: 0 };
    }

    if (settings.selfStar) {
      return { display, stars: reaction.count };
    }

    const users = await reaction.users.fetch({ limit: 100 }).catch(() => undefined);
    const authorStarred = users?.has(message.author.id) === true;
    return { display, stars: reaction.count - (authorStarred ? 1 : 0) };
  }

  private fetchSendable(channelId: string) {
    const channel = this.client.channels.cache.get(channelId);
    return channel?.isSendable() === true && "messages" in channel ? channel : undefined;
  }

  private async deleteCopy(channelId: string, messageId: string): Promise<void> {
    await this.fetchSendable(channelId)
      ?.messages.delete(messageId)
      .catch((error: unknown) => {
        this.logger.debug({ err: toError(error) }, "Starboard copy was already gone");
      });
  }
}

export function createStarboardModule(context: ModuleContext, database: LunaDatabase): BotModule {
  const service = new StarboardService(database);
  const keeper = new StarboardKeeper(
    service,
    context.client,
    (guildId) => context.moduleRuns(guildId, "starboard"),
    context.logger.child({ component: "starboard" }),
  );

  return {
    invalidate: (guildId) => {
      service.invalidate(guildId);
    },
    listeners: [
      listen("messageReactionAdd", "starboard.reaction-add", (reaction) =>
        keeper.refresh(reaction.message),
      ),
      listen("messageReactionRemove", "starboard.reaction-remove", (reaction) =>
        keeper.refresh(reaction.message),
      ),
      listen("messageReactionRemoveAll", "starboard.reaction-clear", (message) =>
        keeper.refresh(message),
      ),
      listen("messageReactionRemoveEmoji", "starboard.reaction-clear-emoji", (reaction) =>
        keeper.refresh(reaction.message),
      ),
      listen("messageDelete", "starboard.message-delete", (message) =>
        keeper.onMessageDelete(message),
      ),
    ],
    name: "starboard",
  };
}
