import { planNames } from "@lunaecho/core";
import type { ReactNode } from "react";

import { guildIconUrl } from "@/lib/discord";
import { workspaceFor } from "@/lib/workspace";

import { setModuleEnabled } from "./actions";
import {
  Breadcrumbs,
  ModuleFrame,
  QuickJump,
  ServerSidebar,
  type ModuleSwitchState,
  type SidebarServer,
} from "./tabs";

export default async function GuildLayout({
  children,
  params,
}: Readonly<{ children: ReactNode; params: Promise<{ botId?: string; guildId: string }> }>) {
  const { app, customBot, guild, guildId, scope, serverList } = await workspaceFor(params);
  const [moduleStates, entitlement] = await Promise.all([
    app.moduleSettings.getStates(guildId),
    app.entitlements.resolveForGuild(guildId),
  ]);
  const states: ModuleSwitchState[] = moduleStates.map(({ enabled, module }) => ({
    available: module.status === "available" && entitlement.capabilities.has(module.id),
    enabled,
    moduleId: module.id,
  }));
  const server: SidebarServer = {
    botName: customBot?.name,
    icon: guildIconUrl(guild),
    name: guild.name,
    plan: planNames[entitlement.planId],
    serverList,
  };

  // The sidebar beside the page on large screens; above it, as a scrolling row, on small ones.
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[16.5rem_minmax(0,1fr)] lg:gap-8">
      <ServerSidebar scope={scope} server={server} states={states} />
      <div className="flex min-w-0 flex-col gap-5">
        <div className="flex items-center justify-between gap-4">
          <Breadcrumbs scope={scope} server={server} />
          <QuickJump scope={scope} />
        </div>
        <ModuleFrame scope={scope} states={states} toggleAction={setModuleEnabled}>
          {children}
        </ModuleFrame>
      </div>
    </div>
  );
}
