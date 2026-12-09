import { ButtonBuilder, ButtonStyle, ComponentType, SeparatorSpacingSize } from "discord.js";
import { describe, expect, it } from "vitest";

import { createPanel, panelColors } from "../../src/infrastructure/discord/components/panel.js";

describe("createPanel", () => {
  it("builds a Components V2 container with title, body, and footer", () => {
    const panel = createPanel({
      body: "Everything is operational.",
      footer: "Live diagnostics",
      title: "LunaEcho",
      tone: "success",
    }).toJSON();

    expect(panel.type).toBe(ComponentType.Container);
    expect(panel.accent_color).toBe(panelColors.success);

    const textComponents = panel.components.filter(
      (component) => component.type === ComponentType.TextDisplay,
    );
    const separator = panel.components.find(
      (component) => component.type === ComponentType.Separator,
    );

    expect(textComponents).toHaveLength(2);
    expect(textComponents[0]?.content).toContain("## LunaEcho");
    expect(textComponents[0]?.content).toContain("Everything is operational.");
    expect(textComponents[1]?.content).toBe("-# Live diagnostics");
    expect(separator).toMatchObject({ divider: true, spacing: SeparatorSpacingSize.Small });
  });

  it("omits the separator when no footer is provided", () => {
    const panel = createPanel({ body: "Body", title: "Title" }).toJSON();

    expect(panel.components).toHaveLength(1);
    expect(panel.components[0]?.type).toBe(ComponentType.TextDisplay);
  });

  it("puts a thumbnail beside the header and adds blocks in order", () => {
    const panel = createPanel({
      blocks: [
        { kind: "separator" },
        {
          accessory: new ButtonBuilder()
            .setCustomId("x")
            .setLabel("Go")
            .setStyle(ButtonStyle.Primary),
          content: "Beside a button",
          kind: "section",
        },
        { content: "No accessory, so plain text", kind: "section" },
        { kind: "gallery", urls: ["https://example.com/a.png"] },
        { content: "", kind: "text" },
      ],
      body: "",
      eyebrow: "Music",
      thumbnailUrl: "https://example.com/art.png",
      title: "Now playing",
    }).toJSON();

    expect(panel.components.map((component) => component.type)).toEqual([
      ComponentType.Section,
      ComponentType.Separator,
      ComponentType.Section,
      ComponentType.TextDisplay,
      ComponentType.MediaGallery,
    ]);
    const head = panel.components[0];
    expect(head?.type === ComponentType.Section && head.components[0]?.content).toBe(
      "-# MUSIC\n## Now playing",
    );
  });
});
