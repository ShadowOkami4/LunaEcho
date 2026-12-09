import {
  EntitlementService,
  createRuntimeEntitlementProvider,
  toError,
  type AppLogger,
  type ModuleId,
} from "@lunaecho/core";
import { connectDatabase } from "@lunaecho/db";
import { sql } from "drizzle-orm";
import {
  BotTaskQueue,
  DrizzleModuleSettingsRepository,
  ModuleSettingsService,
} from "@lunaecho/modules";

import type { Client } from "discord.js";

import type { AppConfig } from "../config/environment.js";
import { readBuildInfo } from "./build-info.js";
import {
  collectTaskHandlers,
  type BotModule,
  type ModuleContext,
} from "../infrastructure/discord/bot-module.js";
import {
  discordCommandSyncTarget,
  syncApplicationCommands,
} from "../infrastructure/discord/commands/command-sync.js";
import { ComponentInteractionRegistry } from "../infrastructure/discord/commands/component-interaction-registry.js";
import { CommandRegistry } from "../infrastructure/discord/commands/command-registry.js";
import { InteractionDispatcher } from "../infrastructure/discord/commands/interaction-dispatcher.js";
import { createDiscordClient, DiscordGateway } from "../infrastructure/discord/discord-gateway.js";
import { syncLunaEmojis } from "../infrastructure/discord/luna-emojis.js";
import {
  logGatewayIntents,
  resolveGatewayIntents,
} from "../infrastructure/discord/gateway-intents.js";
import { BotTaskRunner } from "../infrastructure/tasks/bot-task-runner.js";
import { PeriodicJob } from "../infrastructure/tasks/periodic-job.js";
import { createAutomationModule } from "../modules/automation/automation-module.js";
import { createCommandDefinitions } from "../modules/command-definitions.js";
import { createBirthdaysModule } from "../modules/birthdays/birthdays-module.js";
import { createGiveawaysModule } from "../modules/giveaways/giveaways-module.js";
import { createLevelsModule } from "../modules/levels/levels-module.js";
import { createLogsModule } from "../modules/logs/logs-module.js";
import { createModerationModule } from "../modules/moderation/moderation-module.js";
import { createMusicModule } from "../modules/music/music-module.js";
import { createRolesModule } from "../modules/roles/roles-module.js";
import { createSocialModule } from "../modules/social/social-module.js";
import { createStarboardModule } from "../modules/starboard/starboard-module.js";
import { createSystemModule } from "../modules/system/system-module.js";
import { createTicketsModule } from "../modules/tickets/tickets-module.js";
import { createUtilitiesModule } from "../modules/utilities/utilities-module.js";
import { createVoiceRoomsModule } from "../modules/voice-rooms/voice-rooms-module.js";
import { createWelcomeModule } from "../modules/welcome/welcome-module.js";
import { LunaApplication } from "./luna-application.js";

/** Builds every module and wires their parts into one running bot. */
export async function createApplication(
  config: AppConfig,
  logger: AppLogger,
): Promise<LunaApplication> {
  const databaseLogger = logger.child({ component: "database" });
  const entitlements = new EntitlementService(createRuntimeEntitlementProvider(config.runtimeMode));
  const database = await connectDatabase({
    connectionString: config.databaseUrl,
    onPoolError: (error) => {
      databaseLogger.error({ err: error }, "Idle PostgreSQL connection failed");
    },
  });
  databaseLogger.info("PostgreSQL database ready");

  const gatewayIntents = await resolveGatewayIntents(config.discord.token);
  logGatewayIntents(gatewayIntents, logger.child({ component: "discord.gateway" }));
  const client = createDiscordClient(gatewayIntents.intents);
  const moduleSettings = new ModuleSettingsService(
    new DrizzleModuleSettingsRepository(database.db),
  );
  const context: ModuleContext = {
    client,
    entitlements,
    logger,
    moduleRuns: async (guildId: string, moduleId: ModuleId) =>
      (await entitlements.canUse(guildId, moduleId)) &&
      (await moduleSettings.isEnabled(guildId, moduleId)),
  };

  const moderation = createModerationModule(context, database.db, entitlements);
  const voiceRooms = createVoiceRoomsModule(context, database.db, config.loadTestBotIds);
  const music = createMusicModule(context, database.db, config);
  // Order matters for messages: moderation first, so later modules skip removed messages.
  const modules: readonly BotModule[] = [
    createSystemModule({
      build: readBuildInfo(),
      entitlements,
      moduleSettings,
      musicStatus: music.status,
      pingDatabase: async () => {
        const started = performance.now();
        await database.db.execute(sql`select 1`);
        return Math.round(performance.now() - started);
      },
      runtimeMode: config.runtimeMode,
    }),
    moderation.module,
    voiceRooms.module,
    music.module,
    createUtilitiesModule(context, database.db),
    createLevelsModule(context, database.db),
    createWelcomeModule(context, database.db),
    createRolesModule(context, database.db),
    createTicketsModule(context, database.db),
    createAutomationModule(context, database.db),
    createSocialModule(context, database.db, config),
    createStarboardModule(context, database.db),
    createGiveawaysModule(context, database.db),
    createBirthdaysModule(context, database.db),
    createLogsModule(context, database.db, moderation.actions, (channelId) =>
      voiceRooms.voiceRooms.isManagedRoom(channelId),
    ),
  ];

  const commands = new CommandRegistry(modules.flatMap((module) => module.commands ?? []));
  // The deploy script cannot start modules, so it reads a separate list; keep both in step.
  const commandDefinitions = createCommandDefinitions();
  commands.assertMatches(commandDefinitions);

  const taskRunner = new BotTaskRunner(
    new BotTaskQueue(database.db),
    collectTaskHandlers(modules),
    logger.child({ component: "tasks" }),
  );
  const jobLogger = logger.child({ component: "jobs" });
  const jobs = modules.flatMap((module) =>
    (module.jobs ?? []).map((definition) => new PeriodicJob(definition, jobLogger)),
  );
  const gateway = new DiscordGateway({
    client,
    interactionDispatcher: new InteractionDispatcher(
      commands,
      entitlements,
      logger.child({ component: "discord.interactions" }),
      new ComponentInteractionRegistry(modules.flatMap((module) => module.components ?? [])),
      moduleSettings,
    ),
    listeners: modules.flatMap((module) => module.listeners ?? []),
    logger: logger.child({ component: "discord.gateway" }),
    messageCreateHandlers: modules.flatMap((module) => module.messageHandlers ?? []),
    readyHandlers: [
      ...modules.flatMap((module) => (module.onReady === undefined ? [] : [module.onReady])),
      // The bot's own emojis; panels use Unicode until they are there.
      (readyClient) =>
        syncLunaEmojis(readyClient, logger.child({ component: "discord.emojis" })).catch(
          (error: unknown) => {
            logger.warn({ err: toError(error) }, "LunaEcho emojis could not be synced");
          },
        ),
      // Tasks such as posting panels need a ready client, so polling and jobs start here.
      () => {
        taskRunner.start();

        for (const job of jobs) {
          job.start();
        }

        return Promise.resolve();
      },
      // Managed bots (Cloud and Custom) keep their application's commands in sync themselves, so
      // no manual deploy is forgotten and old per-server commands disappear. Self-hosted
      // operators deploy by hand, since they may test commands in their own server on purpose.
      ...(config.runtimeMode !== "self-hosted"
        ? [
            async (ready: Client<true>) => {
              await syncApplicationCommands(
                discordCommandSyncTarget(ready),
                commandDefinitions,
                logger.child({ component: "discord.commands" }),
              );
            },
          ]
        : []),
    ],
    token: config.discord.token,
  });

  return new LunaApplication(
    gateway,
    logger,
    {
      entitlements,
      moderationActions: moderation.actions,
      moderationSettings: moderation.settings,
      moduleSettings,
    },
    [taskRunner, ...jobs, ...modules.flatMap((module) => module.resources ?? []), database],
  );
}
