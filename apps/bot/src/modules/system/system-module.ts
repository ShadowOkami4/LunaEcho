import type { BotModule } from "../../infrastructure/discord/bot-module.js";
import { createInfoCommand, type InfoCommandDependencies } from "./info-command.js";

/** Always on: commands that belong to LunaEcho itself rather than a module. */
export function createSystemModule(dependencies: InfoCommandDependencies): BotModule {
  return {
    commands: [createInfoCommand(dependencies)],
    invalidate: (guildId) => {
      dependencies.moduleSettings.invalidate(guildId);
    },
    name: "system",
  };
}
