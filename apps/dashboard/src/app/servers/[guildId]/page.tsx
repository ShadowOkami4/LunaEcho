import { planNames } from "@lunaecho/core";
import type { ModerationCase } from "@lunaecho/modules";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";

import { Icon, type IconName } from "@/components/icon";
import { guildIconUrl } from "@/lib/discord";
import { delay } from "@/lib/motion";
import { since } from "@/lib/since";
import { workspaceFor } from "@/lib/workspace";

import { setModuleEnabled } from "./actions";
import { moduleIcons, sectionGroups, sections } from "./sections";
import { HiddenGuild, Notice, Switch } from "./ui";

export const dynamic = "force-dynamic";

const numberFormat = new Intl.NumberFormat("en");

/** Each module keeps one of the logo's colours, in turn. */
const tiles = ["tile-pink", "tile-lavender", "tile-sky"] as const;

const caseText: Readonly<
  Record<ModerationCase["action"], Readonly<{ icon: IconName; label: string }>>
> = {
  automod: { icon: "shield", label: "AutoMod stepped in" },
  ban: { icon: "block", label: "Member banned" },
  kick: { icon: "personRemove", label: "Member kicked" },
  purge: { icon: "delete", label: "Messages purged" },
  timeout: { icon: "timer", label: "Member timed out" },
  unban: { icon: "personAdd", label: "Ban lifted" },
  untimeout: { icon: "timer", label: "Timeout lifted" },
  warn: { icon: "gavel", label: "Member warned" },
};

function Stat({
  icon,
  label,
  tile,
  value,
  wait,
}: Readonly<{ icon: IconName; label: string; tile: string; value: string; wait: number }>) {
  return (
    <div style={delay(wait)} className="glass m3-card rise flex items-center gap-4 p-5">
      <span
        className={`icon-tile-on ${tile} grid size-11 shrink-0 place-items-center rounded-[14px]`}
      >
        <Icon name={icon} className="size-6" />
      </span>
      <div className="min-w-0">
        <p className="display text-[2.5rem]">{value}</p>
        <p className="text-xs text-faint">{label}</p>
      </div>
    </div>
  );
}

export default async function OverviewPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ botId?: string; guildId: string }>;
  searchParams: Promise<{ notice?: string }>;
}>) {
  const { app, base, customBot, guild, guildId, scope } = await workspaceFor(params);
  const [states, entitlement, openTickets, rankedMembers, cases] = await Promise.all([
    app.moduleSettings.getStates(guildId),
    app.entitlements.resolveForGuild(guildId),
    app.tickets.countOpen(guildId),
    app.levels.countMembers(guildId),
    app.moderationCases.listRecent(guildId, 5),
  ]);
  const now = Date.now();
  const icon = guildIconUrl(guild);
  const running = states.filter((state) => state.enabled).length;
  const settingsPage = new Map(
    sections.flatMap((section) =>
      section.moduleId === undefined ? [] : [[section.moduleId, section.href] as const],
    ),
  );

  // The sidebar's order; modules without a settings page come last.
  const order = sectionGroups.flatMap((group) =>
    group.sections.flatMap((section) => (section.moduleId === undefined ? [] : [section.moduleId])),
  );
  const modules = [...states].sort(
    (left, right) =>
      (order.indexOf(left.module.id) + 1 || 99) - (order.indexOf(right.module.id) + 1 || 99),
  );
  // The sidebar's groups; modules without a settings page (Utilities) join the last one.
  const groups = sectionGroups
    .map((group) => ({
      label: group.label,
      modules: modules.filter((state) =>
        group.sections.some((section) => section.moduleId === state.module.id),
      ),
    }))
    .filter((group) => group.modules.length > 0);
  const grouped = new Set(groups.flatMap((group) => group.modules.map((state) => state.module.id)));
  const ungrouped = modules.filter((state) => !grouped.has(state.module.id));
  if (ungrouped.length > 0) {
    groups.push({ label: "More", modules: ungrouped });
  }
  const locked = states.filter(
    (state) =>
      state.module.status === "available" && !entitlement.capabilities.has(state.module.id),
  );

  return (
    <div className="flex flex-col gap-4">
      <Notice code={(await searchParams).notice} />

      <section className="glass page-enter relative flex flex-wrap items-start gap-5 overflow-hidden sm:items-center rounded-m3-xl-inc p-6 sm:p-7">
        {/* The cat's orbit ring, passing behind the header. */}
        <span
          aria-hidden
          className="pointer-events-none absolute -right-16 -bottom-36 h-56 w-[26rem] -rotate-12 rounded-[50%] border-2 border-tertiary/20"
        />
        {icon === null ? (
          <span className="bg-gradient grid size-14 shrink-0 place-items-center rounded-[20px] text-xl sm:size-20 sm:rounded-[26px] sm:text-2xl font-extrabold text-on-primary">
            {guild.name.slice(0, 2)}
          </span>
        ) : (
          <Image
            src={icon}
            alt=""
            width={80}
            height={80}
            className="size-14 rounded-[20px] sm:size-20 sm:rounded-[26px]"
          />
        )}
        <div className="relative min-w-0 flex-1">
          <p className="label text-tertiary uppercase">
            {customBot === undefined ? "Server overview" : `${customBot.name} · server overview`}
          </p>
          <h1 className="display mt-1 truncate text-[clamp(2.4rem,5vw,3.4rem)]">{guild.name}</h1>
          <div className="mt-2.5 flex flex-wrap gap-2 text-xs font-semibold">
            <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-success/12 px-3 text-success">
              <span className="size-1.5 rounded-full bg-success shadow-[0_0_8px_var(--color-success)]" />
              {customBot?.name ?? "LunaEcho"} is here
            </span>
            <span className="inline-flex h-7 items-center rounded-full bg-primary/12 px-3 text-primary">
              {planNames[entitlement.planId]} plan
            </span>
            {guild.approximate_member_count !== undefined && (
              <span className="inline-flex h-7 items-center rounded-full bg-on-surface/6 px-3 text-muted">
                {numberFormat.format(guild.approximate_member_count)} members
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div style={delay(60)} className="glass m3-card rise flex items-center gap-4 p-5">
          <span
            className="ring-progress size-16 shrink-0"
            style={
              { "--value": states.length === 0 ? 0 : running / states.length } as CSSProperties
            }
          />
          <div>
            <p className="display text-gradient text-[2.5rem]">
              {running} / {states.length}
            </p>
            <p className="text-xs text-faint">modules running</p>
          </div>
        </div>
        <Stat
          icon="gavel"
          label="moderation cases so far"
          tile="tile-pink"
          value={numberFormat.format(cases[0]?.caseNumber ?? 0)}
          wait={120}
        />
        <Stat
          icon="confirmationNumber"
          label={openTickets === 1 ? "open ticket" : "open tickets"}
          tile="tile-lavender"
          value={numberFormat.format(openTickets)}
          wait={180}
        />
        <Stat
          icon="militaryTech"
          label="members collecting XP"
          tile="tile-sky"
          value={numberFormat.format(rankedMembers)}
          wait={240}
        />
      </div>

      <div className="grid gap-4 2xl:grid-cols-[minmax(0,1.6fr)_minmax(22rem,1fr)]">
        <section className="glass flex flex-col gap-5 rounded-m3-xl-inc p-5 sm:p-6">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="display text-[2rem]">Modules</h2>
            <span className="text-xs text-faint">
              {running} of {states.length} on · a module that is off keeps its settings.
            </span>
          </header>
          {groups.map((group) => (
            <div key={group.label} className="flex flex-col gap-2.5">
              <p className="flex items-center gap-2 text-xs font-semibold text-faint">
                <span className="label uppercase">{group.label}</span>
                <span className="h-px flex-1 bg-white/6" />
                <span>
                  {group.modules.filter((state) => state.enabled).length} of {group.modules.length}{" "}
                  on
                </span>
              </p>
              <ul className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-2">
                {group.modules.map(({ enabled, module }) => {
                  const index = modules.findIndex((state) => state.module.id === module.id);

                  const included = entitlement.capabilities.has(module.id);
                  const href = settingsPage.get(module.id);
                  const usable = module.status === "available" && included;
                  const name = (
                    <span className="flex items-center gap-1 text-sm font-bold">
                      {module.displayName}
                      {href !== undefined && (
                        <Icon name="chevronRight" className="size-4 text-faint" />
                      )}
                    </span>
                  );

                  return (
                    <li
                      key={module.id}
                      style={delay(Math.min(index, 11) * 30)}
                      className={`rise flex items-center gap-3 rounded-m3-lg bg-on-surface/3 p-3.5 shadow-edge transition-colors hover:bg-on-surface/5 ${
                        usable ? "" : "opacity-60"
                      }`}
                    >
                      <span
                        className={`grid size-10 shrink-0 place-items-center rounded-[13px] transition-colors ${
                          enabled && usable
                            ? `icon-tile-on ${tiles[index % tiles.length]}`
                            : "icon-tile-off"
                        }`}
                      >
                        <Icon name={moduleIcons[module.id] ?? "apps"} className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        {href === undefined ? (
                          name
                        ) : (
                          <Link href={`${base}${href}`} className="hover:text-primary">
                            {name}
                          </Link>
                        )}
                        <p className="truncate text-xs text-faint">{module.description}</p>
                      </div>
                      {module.status === "planned" ? (
                        <span className="text-xs font-semibold text-faint">Later</span>
                      ) : !included ? (
                        <span className="inline-flex h-7 items-center gap-1 rounded-full bg-tertiary/12 px-2.5 text-xs font-semibold text-tertiary">
                          <Icon name="lock" className="size-3.5" />
                          Custom
                        </span>
                      ) : (
                        <form action={setModuleEnabled}>
                          <HiddenGuild scope={scope} />
                          <input type="hidden" name="moduleId" value={module.id} />
                          <input type="hidden" name="enabled" value={String(!enabled)} />
                          <Switch
                            label={`${module.displayName}: ${enabled ? "on" : "off"}`}
                            on={enabled}
                          />
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>

        <div className="grid content-start gap-4 xl:grid-cols-2 2xl:grid-cols-1">
          <section className="glass flex flex-col gap-3 rounded-m3-xl-inc p-5 sm:p-6">
            <header className="flex items-center justify-between gap-2">
              <h2 className="display text-[2rem]">Recent moderation</h2>
              <Link
                href={`${base}/moderation`}
                className="text-sm font-semibold text-tertiary hover:underline"
              >
                All cases
              </Link>
            </header>
            {cases.length === 0 ? (
              <p className="flex items-center gap-3 rounded-m3-lg bg-on-surface/3 p-4 text-sm text-muted">
                <Icon name="checkCircle" className="size-5 text-success" />
                No cases yet. A quiet server.
              </p>
            ) : (
              <ul className="flex flex-col">
                {cases.map((moderationCase) => {
                  const text = caseText[moderationCase.action];

                  return (
                    <li
                      key={moderationCase.caseNumber}
                      className="flex gap-3 border-t border-white/6 py-3 first:border-0 first:pt-1"
                    >
                      <span className="icon-tile-on tile-pink grid size-8 shrink-0 place-items-center rounded-[10px]">
                        <Icon name={text.icon} className="size-[17px]" />
                      </span>
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="font-semibold">
                          {text.label}{" "}
                          <span className="font-normal text-faint">
                            #{moderationCase.caseNumber}
                          </span>
                        </p>
                        <p className="truncate text-muted">{moderationCase.reason}</p>
                      </div>
                      <time
                        dateTime={moderationCase.createdAt.toISOString()}
                        className="shrink-0 pt-0.5 text-xs text-faint"
                      >
                        {since(moderationCase.createdAt, now)}
                      </time>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {customBot === undefined && locked.length > 0 && (
            <section className="relative overflow-hidden rounded-m3-xl-inc bg-[linear-gradient(135deg,rgb(255_154_208_/_0.13),rgb(134_208_255_/_0.08))] p-5 shadow-[inset_0_0_0_1px_rgb(185_162_255_/_0.22)] sm:p-6">
              <p className="label text-primary uppercase">{planNames[entitlement.planId]} plan</p>
              <h2 className="display mt-1 text-[1.7rem]">
                {locked.map((state) => state.module.displayName).join(", ")} come with Custom.
              </h2>
              <p className="mt-2 text-sm text-muted">
                Custom runs LunaEcho as your own bot, with all {states.length} modules.
              </p>
              <a
                href="https://shadowokami.com/LunaEcho#pricing"
                className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-tertiary hover:underline"
              >
                See Custom pricing
                <Icon name="openInNew" className="size-4" />
              </a>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
