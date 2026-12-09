"use server";

import { BirthdayInputError } from "@lunaecho/modules";

import { channelTypes } from "@/lib/discord";

import { SettingsForm } from "../form";

const page = "/birthdays";

export async function saveBirthdaySettings(formData: FormData): Promise<void> {
  const form = await SettingsForm.open(formData, page);

  await form.attempt(async () => {
    await form.app.birthdays.saveSettings(
      {
        channelId: await form.channel("channelId", [channelTypes.text]),
        guildId: form.guildId,
        message: form.text("message"),
        panelChannelId: await form.channel("panelChannelId", [channelTypes.text]),
        roleId: await form.role("roleId"),
        timeZone: form.text("timeZone"),
      },
      form.actorId,
    );
  }, [BirthdayInputError]);
  await form.saved("birthdays");
}

export async function postBirthdayPanel(formData: FormData): Promise<void> {
  const form = await SettingsForm.open(formData, page);
  form.app.birthdays.invalidate(form.guildId);

  if ((await form.app.birthdays.getSettings(form.guildId)).panelChannelId === null) {
    form.finish("birthday-incomplete");
  }

  await form.queue("post-birthday-panel", {});
  form.finish("posted");
}
