import type { AppLogger, EntitlementService, ModuleId } from "@lunaecho/core";
import type { Client, ClientEvents } from "discord.js";

import type { CloseableResource } from "../../app/luna-application.js";
import type { BotTaskHandler } from "../tasks/bot-task-runner.js";
import type { PeriodicJobDefinition } from "../tasks/periodic-job.js";
import type { ChatInputCommand } from "./commands/chat-input-command.js";
import type { ComponentInteractionHandler } from "./commands/component-interaction-registry.js";
import type { MessageCreateHandler } from "./discord-event-handler.js";

/** Reacts to one discord.js client event. Failures are logged and never affect other listeners. */
export type EventListener<Event extends keyof ClientEvents> = Readonly<{
  event: Event;
  handle: (...args: ClientEvents[Event]) => Promise<void>;
  /** Shown in logs when the listener fails. */
  name: string;
}>;

export type AnyEventListener = {
  [Event in keyof ClientEvents]: EventListener<Event>;
}[keyof ClientEvents];

export function listen<Event extends keyof ClientEvents>(
  event: Event,
  name: string,
  handle: (...args: ClientEvents[Event]) => Promise<void>,
): AnyEventListener {
  return { event, handle, name } as AnyEventListener;
}

/**
 * Everything one feature module contributes to the running bot. The application collects these
 * and wires them into the command registry, the gateway, and the task runner.
 */
export type BotModule = Readonly<{
  commands?: readonly ChatInputCommand[];
  components?: readonly ComponentInteractionHandler[];
  /** Drops cached settings for a guild after the dashboard changed them. */
  invalidate?: (guildId: string) => void;
  /** Repeating work; started once the client is ready and stopped on shutdown. */
  jobs?: readonly PeriodicJobDefinition[];
  listeners?: readonly AnyEventListener[];
  /**
   * Runs for every guild message in module order. AutoMod comes first and may stop the chain,
   * so later modules never act on a message it removed.
   */
  messageHandlers?: readonly MessageCreateHandler[];
  name: ModuleId | "system";
  onReady?: (client: Client<true>) => Promise<void>;
  resources?: readonly CloseableResource[];
  /** Handlers for dashboard-queued task kinds. Each kind belongs to exactly one module. */
  tasks?: Readonly<Record<string, BotTaskHandler>>;
}>;

/** What every module factory receives. */
export type ModuleContext = Readonly<{
  client: Client;
  /** The plan's capabilities and quotas, for features that depend on more than a switch. */
  entitlements: EntitlementService;
  logger: AppLogger;
  /** Whether a module may act in a guild: the plan includes it and it is switched on. */
  moduleRuns: (guildId: string, moduleId: ModuleId) => Promise<boolean>;
}>;

/** Reloads cached settings after the dashboard saved a change; handled by the application. */
export const settingsChangedTaskKind = "settings-changed";

export class DuplicateTaskKindError extends Error {
  public constructor(public readonly kind: string) {
    super(`More than one handler for task kind '${kind}'`);
    this.name = "DuplicateTaskKindError";
  }
}

/**
 * Collects every module's task handlers, plus the shared "settings-changed" handler that tells
 * each module to drop its cached settings. Two handlers for one kind is a startup error, since
 * one would silently replace the other.
 */
export function collectTaskHandlers(
  modules: readonly BotModule[],
): ReadonlyMap<string, BotTaskHandler> {
  const handlers = new Map<string, BotTaskHandler>([
    [
      settingsChangedTaskKind,
      (task) => {
        for (const module of modules) {
          module.invalidate?.(task.guildId);
        }

        return Promise.resolve();
      },
    ],
  ]);

  for (const module of modules) {
    for (const [kind, handler] of Object.entries(module.tasks ?? {})) {
      if (handlers.has(kind)) {
        throw new DuplicateTaskKindError(kind);
      }

      handlers.set(kind, handler);
    }
  }

  return handlers;
}
