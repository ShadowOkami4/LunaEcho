import type { RESTPostAPIChatInputApplicationCommandsJSONBody } from "discord.js";

import type { ChatInputCommand } from "./chat-input-command.js";

export class DuplicateCommandError extends Error {
  public constructor(public readonly commandName: string) {
    super(`A command named '${commandName}' is already registered`);
    this.name = "DuplicateCommandError";
  }
}

/**
 * The commands the running bot handles differ from the list deployed to Discord, usually because a
 * new command was added to a module but not to `createCommandDefinitions`.
 */
export class CommandDefinitionDriftError extends Error {
  public constructor(
    public readonly notDeployed: readonly string[],
    public readonly notHandled: readonly string[],
  ) {
    super(
      [
        "Registered commands and deployed command definitions differ.",
        notDeployed.length > 0
          ? `Missing from createCommandDefinitions: ${notDeployed.join(", ")}.`
          : "",
        notHandled.length > 0 ? `Deployed without a handler: ${notHandled.join(", ")}.` : "",
      ]
        .filter((part) => part.length > 0)
        .join(" "),
    );
    this.name = "CommandDefinitionDriftError";
  }
}

export class CommandRegistry {
  private readonly commandsByName: ReadonlyMap<string, ChatInputCommand>;

  public constructor(commands: readonly ChatInputCommand[]) {
    const commandMap = new Map<string, ChatInputCommand>();

    for (const command of commands) {
      if (commandMap.has(command.data.name)) {
        throw new DuplicateCommandError(command.data.name);
      }

      commandMap.set(command.data.name, command);
    }

    this.commandsByName = commandMap;
  }

  public find(commandName: string): ChatInputCommand | undefined {
    return this.commandsByName.get(commandName);
  }

  public definitions(): readonly RESTPostAPIChatInputApplicationCommandsJSONBody[] {
    return [...this.commandsByName.values()].map((command) => command.data);
  }

  /** Throws when the deployable definitions and the registered handlers name different commands. */
  public assertMatches(deployed: readonly RESTPostAPIChatInputApplicationCommandsJSONBody[]): void {
    const deployedNames = new Set(deployed.map((definition) => definition.name));
    const notDeployed = [...this.commandsByName.keys()].filter((name) => !deployedNames.has(name));
    const notHandled = [...deployedNames].filter((name) => !this.commandsByName.has(name));

    if (notDeployed.length > 0 || notHandled.length > 0) {
      throw new CommandDefinitionDriftError(notDeployed.sort(), notHandled.sort());
    }
  }
}
