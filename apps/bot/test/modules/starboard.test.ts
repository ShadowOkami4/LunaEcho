import { describe, expect, it } from "vitest";

import { createStarboardMessage } from "../../src/modules/starboard/starboard-module.js";

const copy = {
  attachments: [
    { contentType: "image/png", url: "https://cdn.example/a.png" },
    { contentType: "application/pdf", url: "https://cdn.example/b.pdf" },
  ],
  authorId: "author",
  channelId: "general",
  content: "A legendary message",
  emoji: "⭐",
  stars: 4,
  url: "https://discord.com/channels/1/2/3",
};

describe("createStarboardMessage", () => {
  it("quotes the message, shows only images, links back, and pings nobody", () => {
    const message = createStarboardMessage(copy);
    const json = JSON.stringify(message.components.map((component) => component.toJSON()));

    expect(message.allowedMentions).toEqual({ parse: [] });
    expect(json).toContain("⭐ **4** · <@author> in <#general>");
    expect(json).toContain("A legendary message");
    expect(json).toContain("https://cdn.example/a.png");
    expect(json).not.toContain("b.pdf");
    expect(json).toContain("https://discord.com/channels/1/2/3");
  });

  it("shortens very long messages", () => {
    const json = JSON.stringify(
      createStarboardMessage({ ...copy, content: "x".repeat(3_000) }).components[0].toJSON(),
    );

    expect(json).toContain(`${"x".repeat(1_500)}…`);
    expect(json).not.toContain("x".repeat(1_501));
  });
});
