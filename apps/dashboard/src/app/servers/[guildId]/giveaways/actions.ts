"use server";

import { GiveawayInputError } from "@lunaecho/modules";

import { channelTypes } from "@/lib/discord";

import { SettingsForm } from "../form";

const durationUnits = { days: 1_440, hours: 60, minutes: 1 } as const;

export async function startGiveaway(formData: FormData): Promise<void> {
  const form = await SettingsForm.open(formData, "/giveaways");
  const unit = form.text("durationUnit");
  const minutesPerUnit =
    unit in durationUnits ? durationUnits[unit as keyof typeof durationUnits] : 0;
  let giveawayId = 0;

  await form.attempt(async () => {
    const giveaway = await form.app.giveaways.create({
      channelId: await form.requiredChannel("channelId", [channelTypes.text]),
      description: form.text("description"),
      durationMinutes: form.number("duration") * minutesPerUnit,
      guildId: form.guildId,
      hostId: form.actorId,
      prize: form.text("prize"),
      requiredRoleId: await form.role("requiredRoleId"),
      winnerCount: form.number("winnerCount"),
    });
    giveawayId = giveaway.id;
  }, [GiveawayInputError]);
  await form.queue("post-giveaway", { giveawayId });
  form.finish("giveaway-started");
}

/** End now, reroll, or cancel; each is checked against the giveaway's current state. */
export async function changeGiveaway(formData: FormData): Promise<void> {
  const form = await SettingsForm.open(formData, "/giveaways");
  const giveawayId = form.number("giveawayId");
  const giveaway = Number.isSafeInteger(giveawayId)
    ? await form.app.giveaways.get(form.guildId, giveawayId)
    : undefined;

  switch (form.text("change")) {
    case "end":
      if (giveaway?.status === "running") {
        await form.queue("end-giveaway", { giveawayId });
        form.finish("giveaway-ending");
      }
      break;
    case "reroll":
      if (giveaway?.status === "ended") {
        await form.queue("reroll-giveaway", { giveawayId });
        form.finish("giveaway-rerolled");
      }
      break;
    case "cancel":
      if ((await form.app.giveaways.cancel(form.guildId, giveawayId)) !== undefined) {
        await form.queue("cancel-giveaway", { giveawayId });
        form.finish("giveaway-cancelled");
      }
      break;
    default:
      break;
  }

  form.finish("giveaway-unchanged");
}
