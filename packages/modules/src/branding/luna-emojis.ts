import { createCanvas, loadImage } from "@napi-rs/canvas";

/**
 * LunaEcho's own emoji set: a white glyph on a soft tile in the logo's gradient (pink, lavender,
 * sky). The bot uploads them to its own application at startup, so they work in every server
 * without a server slot. Glyphs are drawn on a 24 x 24 grid, like the dashboard's icons.
 */
type Glyph = Readonly<{ fill?: string; stroke?: string }>;

const glyphs = {
  claim: {
    fill: "M5.2 16.2 4.3 8.6a.6.6 0 0 1 1-.5l3.5 3 2.7-5.2a.6.6 0 0 1 1 0l2.7 5.2 3.5-3a.6.6 0 0 1 1 .5l-.9 7.6Z",
    stroke: "M5.5 19h13",
  },
  hide: {
    stroke:
      "M4 12s3-5.5 8-5.5 8 5.5 8 5.5-3 5.5-8 5.5S4 12 4 12Z M12 14.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6Z M5 5l14 14",
  },
  limit: {
    stroke:
      "M9 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z M4.5 18c.4-2.3 2.2-3.8 4.5-3.8s4.1 1.5 4.5 3.8 M15.5 11a2.2 2.2 0 1 0 0-4.4 M16.5 14.4c1.6.3 2.8 1.6 3 3.6",
  },
  lock: {
    fill: "M8.5 11h7a2 2 0 0 1 2 2v4.5a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V13a2 2 0 0 1 2-2Z",
    stroke: "M9 11V8.8a3 3 0 0 1 6 0V11",
  },
  loop: {
    stroke:
      "M6.5 11V9.8a2.8 2.8 0 0 1 2.8-2.8H17.5 M15.3 4.8 17.5 7l-2.2 2.2 M17.5 13v1.2a2.8 2.8 0 0 1-2.8 2.8H6.5 M8.7 19.2 6.5 17l2.2-2.2",
  },
  "loop-one": {
    stroke:
      "M6.5 11V9.8a2.8 2.8 0 0 1 2.8-2.8H17.5 M15.3 4.8 17.5 7l-2.2 2.2 M17.5 13v1.2a2.8 2.8 0 0 1-2.8 2.8H6.5 M8.7 19.2 6.5 17l2.2-2.2 M11.2 11.1l1-.7v3.4",
  },
  music: {
    fill: "M9.5 17.3a2.6 2.6 0 1 1-1.6-2.4V7.7a1 1 0 0 1 .8-1l7.4-1.6a1 1 0 0 1 1.2 1v9.6a2.6 2.6 0 1 1-1.6-2.4V8.7l-6.2 1.3Z",
  },
  pause: {
    fill: "M7.6 6.5h2.6a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H7.6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z M13.8 6.5h2.6a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-2.6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z",
  },
  play: {
    fill: "M8.5 6.9v10.2a1 1 0 0 0 1.5.86l8-5.1a1 1 0 0 0 0-1.72l-8-5.1a1 1 0 0 0-1.5.86Z",
  },
  refresh: { stroke: "M18.5 12a6.5 6.5 0 1 1-1.9-4.6 M18.5 4.8v3.6h-3.6" },
  rename: {
    stroke: "M5.8 18.2 6.8 14.6 15.2 6.2a1.8 1.8 0 0 1 2.6 2.6L9.4 17.2Z M13.6 7.8l2.6 2.6",
  },
  show: {
    fill: "M12 14.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8Z",
    stroke: "M4 12s3-5.5 8-5.5 8 5.5 8 5.5-3 5.5-8 5.5S4 12 4 12Z",
  },
  shuffle: {
    stroke:
      "M4.5 8h2.4c1.6 0 3.1.8 4 2.2l1.9 3.1c.9 1.4 2.4 2.2 4 2.2h2.7 M17.3 13.3l2.2 2.2-2.2 2.2 M4.5 16h2.4c1 0 1.9-.3 2.7-.8 M14.2 8.8c.8-.5 1.7-.8 2.7-.8h2.6 M17.3 5.8 19.5 8l-2.2 2.2",
  },
  skip: {
    fill: "M5.8 6.9v10.2a1 1 0 0 0 1.5.86l7.2-5.1a1 1 0 0 0 0-1.72L7.3 6.04a1 1 0 0 0-1.5.86Z M16.2 6.5h1.6a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-1.6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z",
  },
  stop: {
    fill: "M8.5 7h7A1.5 1.5 0 0 1 17 8.5v7a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 15.5v-7A1.5 1.5 0 0 1 8.5 7Z",
  },
  unlock: {
    fill: "M8.5 11h7a2 2 0 0 1 2 2v4.5a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V13a2 2 0 0 1 2-2Z",
    stroke: "M9 11V8.8a3 3 0 0 1 5.8-1.1",
  },
  "volume-down": {
    fill: "M4.5 10v4a1 1 0 0 0 1 1h2.2l3.4 2.9a.9.9 0 0 0 1.5-.7V6.8a.9.9 0 0 0-1.5-.7L7.7 9H5.5a1 1 0 0 0-1 1Z",
    stroke: "M15.5 12h4",
  },
  "volume-up": {
    fill: "M4.5 10v4a1 1 0 0 0 1 1h2.2l3.4 2.9a.9.9 0 0 0 1.5-.7V6.8a.9.9 0 0 0-1.5-.7L7.7 9H5.5a1 1 0 0 0-1 1Z",
    stroke: "M15.3 12h4.4 M17.5 9.8v4.4",
  },
} as const satisfies Readonly<Record<string, Glyph>>;

export type LunaEmojiName = keyof typeof glyphs;

export const lunaEmojiNames = Object.keys(glyphs) as LunaEmojiName[];

/**
 * Bumped whenever a glyph or the tile changes. Uploaded emojis carry it in their name, so the
 * bot replaces an older set instead of keeping it.
 */
export const lunaEmojiVersion = 1;

/** "le1_volume_up": Discord allows letters, digits and underscores, 2–32 characters. */
export function lunaEmojiUploadName(name: LunaEmojiName): string {
  return `le${lunaEmojiVersion}_${name.replaceAll("-", "_")}`;
}

/** Any version's name, to find older uploads. */
export const lunaEmojiNamePattern = /^le(\d+)_[a-z_]+$/;

export const lunaEmojiSize = 128;

/** The SVG of one emoji: the gradient tile, a soft top light, and the white glyph. */
export function lunaEmojiSvg(name: LunaEmojiName): string {
  const glyph: Glyph = glyphs[name];
  const fill = glyph.fill === undefined ? "" : `<path d="${glyph.fill}" fill="#fff"/>`;
  const stroke =
    glyph.stroke === undefined
      ? ""
      : `<path d="${glyph.stroke}" fill="none" stroke="#fff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
<defs>
<linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#f07ac0"/><stop offset=".5" stop-color="#a58cff"/><stop offset="1" stop-color="#62b8f2"/>
</linearGradient>
<linearGradient id="l" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/>
</linearGradient>
</defs>
<rect x="4" y="4" width="120" height="120" rx="36" fill="url(#g)"/>
<rect x="4" y="4" width="120" height="120" rx="36" fill="url(#l)"/>
<g transform="translate(16 16) scale(4)" filter="none">${fill}${stroke}</g>
</svg>`;
}

/** One emoji as PNG bytes, ready to upload. */
export async function renderLunaEmoji(name: LunaEmojiName): Promise<Buffer> {
  const canvas = createCanvas(lunaEmojiSize, lunaEmojiSize);
  const image = await loadImage(Buffer.from(lunaEmojiSvg(name)));
  canvas.getContext("2d").drawImage(image, 0, 0, lunaEmojiSize, lunaEmojiSize);
  return canvas.toBuffer("image/png");
}
