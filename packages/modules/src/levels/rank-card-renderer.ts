import { createCanvas, loadImage, type SKRSContext2D } from "@napi-rs/canvas";

import {
  cardFontStack,
  registerCardFonts,
  welcomeCardInitials,
} from "../welcome/welcome-card-renderer.js";

export const rankCardSize = { height: 240, width: 960 } as const;

export type RankCardPicture = Readonly<{
  /** PNG or JPEG bytes of the member's avatar; initials are drawn without one. */
  avatar?: Uint8Array | undefined;
  displayName: string;
  level: number;
  progress: Readonly<{ current: number; needed: number }>;
  rank: number | undefined;
  totalXp: number;
}>;

const pink = "#ff9ad0";
const lavender = "#b9a2ff";
const sky = "#86d0ff";
const ink = "#f3efff";
const muted = "#a59fc6";
const numberFormat = new Intl.NumberFormat("en-US");

function rounded(context: SKRSContext2D, x: number, y: number, w: number, h: number, r: number) {
  context.beginPath();
  context.roundRect(x, y, w, h, r);
}

function logoGradient(context: SKRSContext2D, x: number, width: number) {
  const gradient = context.createLinearGradient(x, 0, x + width, 0);
  gradient.addColorStop(0, pink);
  gradient.addColorStop(0.5, lavender);
  gradient.addColorStop(1, sky);
  return gradient;
}

/** Shrinks the text until it fits, then cuts it with an ellipsis. */
function fit(context: SKRSContext2D, text: string, weight: number, size: number, max: number) {
  let current = size;
  context.font = `${weight} ${current}px ${cardFontStack}`;

  while (context.measureText(text).width > max && current > size * 0.6) {
    current -= 2;
    context.font = `${weight} ${current}px ${cardFontStack}`;
  }

  let shown = text;

  while (shown.length > 1 && context.measureText(shown).width > max) {
    shown = `${shown.slice(0, -2)}…`;
  }

  return shown;
}

/** A small rounded label such as "LEVEL 4", drawn right-aligned at x; returns its left edge. */
function chip(context: SKRSContext2D, label: string, value: string, right: number, y: number) {
  context.font = `600 15px ${cardFontStack}`;
  const labelWidth = context.measureText(label).width;
  context.font = `800 26px ${cardFontStack}`;
  const valueWidth = context.measureText(value).width;
  const width = labelWidth + valueWidth + 46;
  const left = right - width;

  rounded(context, left, y, width, 46, 23);
  context.fillStyle = "rgba(255, 255, 255, 0.07)";
  context.fill();
  context.strokeStyle = "rgba(185, 162, 255, 0.28)";
  context.lineWidth = 1.5;
  context.stroke();

  context.textBaseline = "middle";
  context.textAlign = "left";
  context.fillStyle = muted;
  context.font = `600 15px ${cardFontStack}`;
  context.fillText(label, left + 18, y + 24);
  context.fillStyle = ink;
  context.font = `800 26px ${cardFontStack}`;
  context.fillText(value, left + 28 + labelWidth, y + 24);
  return left;
}

/** Draws a member's rank with a progress bar to the next level, as PNG bytes. */
export async function renderRankCard(
  picture: RankCardPicture,
  options: Readonly<{ fontFolder?: string }> = {},
): Promise<Buffer> {
  registerCardFonts(options.fontFolder);
  const { height, width } = rankCardSize;
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");

  // Panel: dark navy with the logo's colours glowing in two corners, and a faint edge.
  rounded(context, 0, 0, width, height, 36);
  context.save();
  context.clip();
  context.fillStyle = "#120e2b";
  context.fillRect(0, 0, width, height);

  for (const [x, y, radius, color] of [
    [width - 60, -40, 320, "rgba(255, 154, 208, 0.22)"],
    [80, height + 60, 300, "rgba(134, 208, 255, 0.16)"],
  ] as const) {
    const glow = context.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, color);
    glow.addColorStop(1, "rgba(18, 14, 43, 0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);
  }

  // A few stars, always in the same places.
  context.fillStyle = "rgba(255, 255, 255, 0.5)";
  for (const [x, y, r] of [
    [300, 30, 1.4],
    [520, 210, 1.1],
    [690, 36, 1.6],
    [860, 190, 1.2],
    [410, 120, 0.9],
    [930, 96, 1],
  ] as const) {
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }

  context.restore();
  rounded(context, 1, 1, width - 2, height - 2, 35);
  context.strokeStyle = "rgba(185, 162, 255, 0.22)";
  context.lineWidth = 2;
  context.stroke();

  // Avatar inside a gradient ring.
  const cx = 130;
  const cy = height / 2;
  const radius = 78;
  context.beginPath();
  context.arc(cx, cy, radius + 7, 0, Math.PI * 2);
  context.fillStyle = logoGradient(context, cx - radius, radius * 2);
  context.fill();
  context.beginPath();
  context.arc(cx, cy, radius + 2, 0, Math.PI * 2);
  context.fillStyle = "#120e2b";
  context.fill();

  context.save();
  context.beginPath();
  context.arc(cx, cy, radius, 0, Math.PI * 2);
  context.clip();
  const avatar =
    picture.avatar === undefined
      ? undefined
      : await loadImage(picture.avatar).catch(() => undefined);

  if (avatar === undefined) {
    context.fillStyle = logoGradient(context, cx - radius, radius * 2);
    context.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    context.fillStyle = "#1e1a3d";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = `800 60px ${cardFontStack}`;
    context.fillText(welcomeCardInitials(picture.displayName), cx, cy + 2);
  } else {
    context.drawImage(avatar, cx - radius, cy - radius, radius * 2, radius * 2);
  }

  context.restore();

  // Chips on the right: level and rank.
  const left = 250;
  const right = width - 40;
  const rankLeft = chip(
    context,
    "RANK",
    picture.rank === undefined ? "–" : `#${numberFormat.format(picture.rank)}`,
    right,
    34,
  );
  const levelLeft = chip(context, "LEVEL", numberFormat.format(picture.level), rankLeft - 12, 34);

  // Name, as big as fits beside the chips.
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.fillStyle = ink;
  context.fillText(fit(context, picture.displayName, 800, 44, levelLeft - left - 24), left, 78);

  // Progress bar to the next level.
  const needed = Math.max(1, picture.progress.needed);
  const share = Math.min(1, Math.max(0, picture.progress.current / needed));
  const barY = 128;
  const barHeight = 30;
  const barWidth = right - left;
  rounded(context, left, barY, barWidth, barHeight, barHeight / 2);
  context.fillStyle = "rgba(255, 255, 255, 0.08)";
  context.fill();

  if (share > 0) {
    const filled = Math.max(barHeight, barWidth * share);
    context.save();
    context.shadowColor = "rgba(255, 154, 208, 0.55)";
    context.shadowBlur = 18;
    rounded(context, left, barY, filled, barHeight, barHeight / 2);
    context.fillStyle = logoGradient(context, left, barWidth);
    context.fill();
    context.restore();
    // A soft highlight on the top half of the fill.
    rounded(context, left + 4, barY + 4, Math.max(0, filled - 8), barHeight / 2 - 4, 8);
    context.fillStyle = "rgba(255, 255, 255, 0.22)";
    context.fill();
  }

  // XP under the bar: progress on the left, the total on the right.
  context.textBaseline = "alphabetic";
  context.font = `700 22px ${cardFontStack}`;
  context.fillStyle = ink;
  const progressText = `${numberFormat.format(picture.progress.current)} / ${numberFormat.format(needed)} XP`;
  context.fillText(progressText, left, barY + barHeight + 38);
  const progressWidth = context.measureText(progressText).width;
  context.font = `500 18px ${cardFontStack}`;
  context.fillStyle = muted;
  context.fillText(
    `to level ${numberFormat.format(picture.level + 1)}`,
    left + progressWidth + 12,
    barY + barHeight + 38,
  );
  context.textAlign = "right";
  context.fillText(
    `${numberFormat.format(picture.totalXp)} XP in total`,
    right,
    barY + barHeight + 38,
  );

  return canvas.toBuffer("image/png");
}
