import {
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
  type ActionRowBuilder,
  type ButtonBuilder,
  type MessageActionRowComponentBuilder,
} from "discord.js";

export type PanelTone = "danger" | "info" | "neutral" | "success" | "warning";

type Row = ActionRowBuilder<MessageActionRowComponentBuilder>;

/**
 * One piece of a panel below its header, in Components V2 terms:
 * - text: a text display, with Discord markdown
 * - section: text with a thumbnail or a button beside it (an accessory takes one of the two)
 * - separator: a gap, with or without a line
 * - gallery: up to ten pictures
 * - row: buttons or one select menu
 */
export type PanelBlock =
  | Readonly<{ kind: "text"; content: string }>
  | Readonly<{
      accessory?: ButtonBuilder;
      content: string;
      kind: "section";
      thumbnailUrl?: string | null;
    }>
  | Readonly<{ divider?: boolean; kind: "separator"; large?: boolean }>
  | Readonly<{ kind: "gallery"; urls: readonly string[] }>
  | Readonly<{ kind: "row"; row: Row }>;

export type PanelOptions = Readonly<{
  body: string;
  /** Richer content between the header and the rows. */
  blocks?: readonly PanelBlock[];
  /** A small uppercase line above the title, naming the module or the kind of message. */
  eyebrow?: string;
  footer?: string;
  /** Buttons and select menus shown below the content, one row each. */
  rows?: readonly Row[];
  /** A picture beside the header, such as album art, an avatar, or the server icon. */
  thumbnailUrl?: string | null;
  title: string;
  tone?: PanelTone;
}>;

/** LunaEcho's own palette (the logo's pink, lavender and sky, plus status colours). */
export const panelColors = {
  danger: 0xff6b8a,
  info: 0xb9a2ff,
  neutral: 0x8f88b3,
  success: 0x73e49a,
  warning: 0xe8c173,
} as const satisfies Readonly<Record<PanelTone, number>>;

const separator = (divider = true, large = false) =>
  new SeparatorBuilder()
    .setDivider(divider)
    .setSpacing(large ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small);

const text = (content: string) => new TextDisplayBuilder().setContent(content);

/** Discord rejects empty text displays, so blank pieces are dropped before building. */
function header(options: PanelOptions): string {
  return [
    options.eyebrow === undefined ? undefined : `-# ${options.eyebrow.toUpperCase()}`,
    `## ${options.title}`,
    options.body === "" ? undefined : options.body,
  ]
    .filter((line) => line !== undefined)
    .join("\n");
}

function addBlock(container: ContainerBuilder, block: PanelBlock): void {
  switch (block.kind) {
    case "text":
      if (block.content !== "") {
        container.addTextDisplayComponents(text(block.content));
      }
      return;
    case "section": {
      const section = new SectionBuilder().addTextDisplayComponents(text(block.content));

      if (block.accessory !== undefined) {
        section.setButtonAccessory(block.accessory);
      } else if (block.thumbnailUrl !== undefined && block.thumbnailUrl !== null) {
        section.setThumbnailAccessory(new ThumbnailBuilder().setURL(block.thumbnailUrl));
      } else {
        container.addTextDisplayComponents(text(block.content));
        return;
      }

      container.addSectionComponents(section);
      return;
    }
    case "separator":
      container.addSeparatorComponents(separator(block.divider ?? true, block.large ?? false));
      return;
    case "gallery":
      if (block.urls.length > 0) {
        container.addMediaGalleryComponents(
          new MediaGalleryBuilder().addItems(
            ...block.urls.slice(0, 10).map((url) => new MediaGalleryItemBuilder().setURL(url)),
          ),
        );
      }
      return;
    case "row":
      container.addActionRowComponents(block.row);
      return;
  }
}

/** Creates a Components V2 container for consistent bot responses. */
export function createPanel(options: PanelOptions): ContainerBuilder {
  const container = new ContainerBuilder().setAccentColor(panelColors[options.tone ?? "info"]);

  addBlock(container, {
    content: header(options),
    kind: "section",
    thumbnailUrl: options.thumbnailUrl ?? null,
  });

  for (const block of options.blocks ?? []) {
    addBlock(container, block);
  }

  if (options.rows !== undefined && options.rows.length > 0) {
    container.addActionRowComponents(...options.rows);
  }

  if (options.footer !== undefined) {
    container
      .addSeparatorComponents(separator())
      .addTextDisplayComponents(text(`-# ${options.footer}`));
  }

  return container;
}
