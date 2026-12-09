"use server";

import { StarboardInputError } from "@lunaecho/modules";

import { channelTypes } from "@/lib/discord";

import { SettingsForm } from "../form";

export async function saveStarboardSettings(formData: FormData): Promise<void> {
  const form = await SettingsForm.open(formData, "/starboard");

  await form.attempt(async () => {
    await form.app.starboard.save(
      {
        channelId: await form.channel("channelId", [channelTypes.text]),
        emoji: form.text("emoji"),
        guildId: form.guildId,
        ignoredChannelIds: await form.channels("ignoredChannelIds", [channelTypes.text]),
        selfStar: form.checked("selfStar"),
        threshold: form.number("threshold"),
      },
      form.actorId,
    );
  }, [StarboardInputError]);
  await form.saved("starboard");
}
