import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createCanvas,
  GlobalFonts,
  loadImage,
  type Image,
  type SKRSContext2D,
} from "@napi-rs/canvas";

export const welcomeCardSize = { height: 450, width: 1024 } as const;

/**
 * "glass" sets avatar and text on a frosted panel; "spotlight" puts a large avatar in a glowing
 * halo above the text.
 */
export const welcomeCardLayouts = ["centered", "left", "glass", "spotlight"] as const;
export type WelcomeCardLayout = (typeof welcomeCardLayouts)[number];

/** Built-in backgrounds in the LunaEcho palette; "image" uses the uploaded picture. */
export const welcomeCardBackgrounds = [
  "luna",
  "night",
  "aurora",
  "sunset",
  "ocean",
  "forest",
  "ember",
  "starfield",
  "grid",
  "image",
] as const;
export type WelcomeCardBackground = (typeof welcomeCardBackgrounds)[number];

export type WelcomeCardDesign = Readonly<{
  accentColor: string;
  background: WelcomeCardBackground;
  layout: WelcomeCardLayout;
  /** 0–80: how much the background is darkened behind the text. */
  overlayOpacity: number;
  textColor: string;
}>;

export type WelcomeCardContent = Readonly<{
  /** The member's avatar as PNG or JPEG bytes; initials are drawn without one. */
  avatar?: Uint8Array | undefined;
  /** Shown in the avatar circle when there is no avatar. */
  displayName: string;
  subtitle: string;
  title: string;
}>;

/**
 * The two subset files are separate families: registered under one name, the extended subset
 * would shadow the basic Latin letters. The font list falls back from one to the other.
 */
export const cardFontStack = `"LunaEcho Card", "LunaEcho Card Extended"`;
const fontStack = cardFontStack;
const fontFiles = [
  ["roboto-flex-latin.woff2", "LunaEcho Card"],
  ["roboto-flex-latin-ext.woff2", "LunaEcho Card Extended"],
] as const;
let fontsRegistered = false;

/** The font files shipped with this package, next to `src` and `dist`. */
export function defaultWelcomeCardFontFolder(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "fonts");
}

/** Registers the card fonts once per process; rank cards use them too. */
export function registerCardFonts(fontFolder = defaultWelcomeCardFontFolder()): void {
  if (fontsRegistered) {
    return;
  }

  for (const [file, family] of fontFiles) {
    GlobalFonts.registerFromPath(resolve(fontFolder, file), family);
  }

  fontsRegistered = true;
}

type BackgroundPreset = Readonly<{
  base: string;
  /** Radial glows as [x, y, colour], with x and y relative to the card. */
  glows: readonly (readonly [number, number, string])[];
  /** Drawn over the glows. */
  pattern?: "grid" | "stars";
}>;

const backgroundPresets: Readonly<
  Record<Exclude<WelcomeCardBackground, "image">, BackgroundPreset>
> = {
  aurora: {
    base: "#0f1a24",
    glows: [
      [0.15, 0.2, "rgba(120, 220, 200, 0.45)"],
      [0.85, 0.85, "rgba(158, 207, 255, 0.4)"],
    ],
  },
  luna: {
    base: "#191115",
    glows: [
      [0.1, 0.15, "rgba(158, 207, 255, 0.42)"],
      [0.9, 0.9, "rgba(255, 133, 210, 0.5)"],
    ],
  },
  night: {
    base: "#100c14",
    glows: [
      [0.5, -0.1, "rgba(171, 116, 255, 0.35)"],
      [0.5, 1.2, "rgba(255, 133, 210, 0.18)"],
    ],
  },
  sunset: {
    base: "#2a1219",
    glows: [
      [0.1, 0.9, "rgba(255, 170, 110, 0.5)"],
      [0.9, 0.1, "rgba(255, 133, 210, 0.45)"],
    ],
  },
  ocean: {
    base: "#07141f",
    glows: [
      [0.2, 1.1, "rgba(40, 140, 220, 0.55)"],
      [0.85, 0.05, "rgba(90, 230, 230, 0.35)"],
    ],
  },
  forest: {
    base: "#0c1610",
    glows: [
      [0.15, 0.85, "rgba(90, 200, 120, 0.42)"],
      [0.9, 0.15, "rgba(200, 230, 140, 0.28)"],
    ],
  },
  ember: {
    base: "#170a08",
    glows: [
      [0.5, 1.2, "rgba(255, 90, 50, 0.55)"],
      [0.05, 0.1, "rgba(255, 180, 80, 0.3)"],
    ],
  },
  starfield: {
    base: "#06060f",
    glows: [
      [0.8, 0.2, "rgba(171, 116, 255, 0.28)"],
      [0.15, 0.95, "rgba(158, 207, 255, 0.2)"],
    ],
    pattern: "stars",
  },
  grid: {
    base: "#0b0a16",
    glows: [
      [0.5, 0, "rgba(171, 116, 255, 0.35)"],
      [0.9, 1, "rgba(255, 133, 210, 0.25)"],
    ],
    pattern: "grid",
  },
};

/** A small seeded generator, so every card draws the same stars. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;
    return state / 4_294_967_296;
  };
}

function drawPattern(context: SKRSContext2D, pattern: "grid" | "stars"): void {
  const { height, width } = welcomeCardSize;

  if (pattern === "stars") {
    const random = seededRandom(0x1a2b3c);

    for (let star = 0; star < 160; star += 1) {
      const radius = random() < 0.9 ? 0.6 + random() * 0.8 : 1.6 + random();
      context.globalAlpha = 0.35 + random() * 0.65;
      context.fillStyle = "#ffffff";
      context.beginPath();
      context.arc(random() * width, random() * height, radius, 0, Math.PI * 2);
      context.fill();
    }

    context.globalAlpha = 1;
    return;
  }

  context.strokeStyle = "rgba(255, 255, 255, 0.06)";
  context.lineWidth = 1;
  context.beginPath();

  for (let x = 0.5; x < width; x += 48) {
    context.moveTo(x, 0);
    context.lineTo(x, height);
  }

  for (let y = 0.5; y < height; y += 48) {
    context.moveTo(0, y);
    context.lineTo(width, y);
  }

  context.stroke();
}

function drawCover(context: SKRSContext2D, image: Image, width: number, height: number): void {
  const scale = Math.max(width / image.width, height / image.height);
  const drawWidth = image.width * scale;
  const drawHeight = image.height * scale;
  context.drawImage(
    image,
    (width - drawWidth) / 2,
    (height - drawHeight) / 2,
    drawWidth,
    drawHeight,
  );
}

function drawPreset(context: SKRSContext2D, preset: Exclude<WelcomeCardBackground, "image">): void {
  const { height, width } = welcomeCardSize;
  const { base, glows, pattern } = backgroundPresets[preset];
  context.fillStyle = base;
  context.fillRect(0, 0, width, height);

  for (const [x, y, color] of glows) {
    const gradient = context.createRadialGradient(
      x * width,
      y * height,
      0,
      x * width,
      y * height,
      width * 0.7,
    );
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
  }

  if (pattern !== undefined) {
    drawPattern(context, pattern);
  }
}

function roundedRectangle(
  context: SKRSContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

/** A soft glow in the accent colour; `color` is any CSS colour, the glow fades to transparent. */
function drawHalo(
  context: SKRSContext2D,
  color: string,
  centerX: number,
  centerY: number,
  radius: number,
): void {
  context.save();
  const gradient = context.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.globalAlpha = 0.55;
  context.fillStyle = gradient;
  context.fillRect(centerX - radius, centerY - radius, radius * 2, radius * 2);
  context.restore();
}

/**
 * The first two letters or digits of the name. Emoji and symbols are skipped: the card font has
 * no glyphs for them, so they would draw as empty boxes.
 */
export function welcomeCardInitials(displayName: string): string {
  const letters = (displayName.match(/[\p{L}\p{N}]/gu) ?? []).slice(0, 2).join("").toUpperCase();
  return letters.length === 0 ? "?" : letters;
}

/** Shrinks the font until the text fits, then cuts it with an ellipsis as a last resort. */
function fitText(
  context: SKRSContext2D,
  text: string,
  weight: number,
  size: number,
  maxWidth: number,
): string {
  let fontSize = size;
  context.font = `${weight} ${fontSize}px ${fontStack}`;

  while (context.measureText(text).width > maxWidth && fontSize > size * 0.55) {
    fontSize -= 2;
    context.font = `${weight} ${fontSize}px ${fontStack}`;
  }

  // Cut by code points, so an emoji is never split into a broken half.
  const characters = Array.from(text);
  let shown = text;

  while (characters.length > 1 && context.measureText(shown).width > maxWidth) {
    characters.pop();
    shown = `${characters.join("").trimEnd()}…`;
  }

  return shown;
}

async function drawAvatar(
  context: SKRSContext2D,
  content: WelcomeCardContent,
  design: WelcomeCardDesign,
  centerX: number,
  centerY: number,
  radius: number,
): Promise<void> {
  // Accent ring with a dark gap, like the avatar rings of Discord profile cards.
  context.beginPath();
  context.arc(centerX, centerY, radius + 10, 0, Math.PI * 2);
  context.fillStyle = design.accentColor;
  context.fill();
  context.beginPath();
  context.arc(centerX, centerY, radius + 4, 0, Math.PI * 2);
  context.fillStyle = "#140c10";
  context.fill();

  context.save();
  context.beginPath();
  context.arc(centerX, centerY, radius, 0, Math.PI * 2);
  context.clip();

  const avatar =
    content.avatar === undefined
      ? undefined
      : await loadImage(content.avatar).catch(() => undefined);

  if (avatar === undefined) {
    context.fillStyle = "#3c3237";
    context.fillRect(centerX - radius, centerY - radius, radius * 2, radius * 2);
    context.fillStyle = design.textColor;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = `700 ${Math.round(radius * 0.8)}px ${fontStack}`;
    context.fillText(welcomeCardInitials(content.displayName), centerX, centerY + 2);
  } else {
    context.drawImage(avatar, centerX - radius, centerY - radius, radius * 2, radius * 2);
  }

  context.restore();
}

/** Draws a welcome or goodbye card and returns it as PNG bytes. */
export async function renderWelcomeCard(
  options: Readonly<{
    backgroundImage?: Uint8Array | undefined;
    content: WelcomeCardContent;
    design: WelcomeCardDesign;
    fontFolder?: string;
  }>,
): Promise<Buffer> {
  registerCardFonts(options.fontFolder ?? defaultWelcomeCardFontFolder());
  const { content, design } = options;
  const { height, width } = welcomeCardSize;
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");

  const background =
    design.background === "image" && options.backgroundImage !== undefined
      ? await loadImage(options.backgroundImage).catch(() => undefined)
      : undefined;

  if (background === undefined) {
    drawPreset(context, design.background === "image" ? "luna" : design.background);
  } else {
    drawCover(context, background, width, height);
  }

  // Darkening keeps the text readable on bright pictures.
  context.fillStyle = `rgba(10, 6, 8, ${Math.min(80, Math.max(0, design.overlayOpacity)) / 100})`;
  context.fillRect(0, 0, width, height);

  context.fillStyle = design.textColor;
  context.textBaseline = "alphabetic";

  if (design.layout === "glass") {
    const panel = { height: 250, width: 880, x: 72, y: 100 };
    context.save();
    roundedRectangle(context, panel.x, panel.y, panel.width, panel.height, 32);
    context.fillStyle = "rgba(255, 255, 255, 0.08)";
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = "rgba(255, 255, 255, 0.16)";
    context.stroke();
    context.restore();

    const avatarX = panel.x + 140;
    const avatarY = panel.y + panel.height / 2;
    await drawAvatar(context, content, design, avatarX, avatarY, 88);
    context.fillStyle = design.textColor;
    context.textAlign = "left";
    const textLeft = avatarX + 130;
    const maxWidth = panel.x + panel.width - textLeft - 40;
    const title = fitText(context, content.title, 800, 52, maxWidth);
    context.fillText(title, textLeft, avatarY + 2);
    context.globalAlpha = 0.82;
    const subtitle = fitText(context, content.subtitle, 500, 28, maxWidth);
    context.fillText(subtitle, textLeft, avatarY + 48);
  } else if (design.layout === "spotlight") {
    drawHalo(context, design.accentColor, width / 2, 160, 260);
    await drawAvatar(context, content, design, width / 2, 160, 108);
    context.fillStyle = design.textColor;
    context.textAlign = "center";
    const title = fitText(context, content.title.toUpperCase(), 800, 50, width - 120);
    context.fillText(title, width / 2, 355);
    context.globalAlpha = 0.82;
    const subtitle = fitText(context, content.subtitle, 500, 28, width - 160);
    context.fillText(subtitle, width / 2, 400);
  } else if (design.layout === "centered") {
    await drawAvatar(context, content, design, width / 2, 150, 92);
    context.fillStyle = design.textColor;
    context.textAlign = "center";
    const title = fitText(context, content.title, 800, 58, width - 120);
    context.fillText(title, width / 2, 330);
    context.globalAlpha = 0.82;
    const subtitle = fitText(context, content.subtitle, 500, 30, width - 160);
    context.fillText(subtitle, width / 2, 380);
  } else {
    await drawAvatar(context, content, design, 225, height / 2, 120);
    context.fillStyle = design.textColor;
    context.textAlign = "left";
    const textLeft = 410;
    const title = fitText(context, content.title, 800, 58, width - textLeft - 60);
    context.fillText(title, textLeft, height / 2 + 4);
    context.globalAlpha = 0.82;
    const subtitle = fitText(context, content.subtitle, 500, 30, width - textLeft - 60);
    context.fillText(subtitle, textLeft, height / 2 + 54);
  }

  context.globalAlpha = 1;
  // A thin accent bar ties the card to the server's chosen colour.
  context.fillStyle = design.accentColor;
  context.fillRect(0, height - 6, width, 6);

  return canvas.toBuffer("image/png");
}

export class WelcomeCardImageError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "WelcomeCardImageError";
  }
}

export const maximumBackgroundUploadBytes = 5 * 1024 * 1024;

/**
 * Turns an uploaded picture into the stored background: decoded (which rejects anything that is
 * not an image), cropped to the card's shape, and re-encoded as JPEG. Nothing of the original
 * file, such as metadata, survives.
 */
export async function prepareWelcomeCardBackground(upload: Uint8Array): Promise<Buffer> {
  if (upload.byteLength === 0 || upload.byteLength > maximumBackgroundUploadBytes) {
    throw new WelcomeCardImageError("Upload a picture of at most 5 MB.");
  }

  const image = await loadImage(upload).catch(() => {
    throw new WelcomeCardImageError("That file is not a PNG, JPEG, or WebP picture.");
  });

  if (image.width < 200 || image.height < 100) {
    throw new WelcomeCardImageError("The picture must be at least 200 × 100 pixels.");
  }

  const { height, width } = welcomeCardSize;
  const canvas = createCanvas(width, height);
  drawCover(canvas.getContext("2d"), image, width, height);
  return canvas.toBuffer("image/jpeg", 88);
}
