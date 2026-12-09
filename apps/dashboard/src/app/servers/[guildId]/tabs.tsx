"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { Icon } from "@/components/icon";
import { FormSwitch } from "@/components/submit-button";
import { scopeBase, type Scope } from "@/lib/scope";

import { sectionGroups, sections, type Section } from "./sections";

function useCurrentSection(scope: Scope): Section | undefined {
  const pathname = usePathname();
  const base = scopeBase(scope);
  return sections.find((section) => pathname === `${base}${section.href}`);
}

export type ModuleSwitchState = Readonly<{
  /** False when the module is planned or not part of the server's plan. */
  available: boolean;
  enabled: boolean;
  moduleId: string;
}>;

export type SidebarServer = Readonly<{
  /** The Custom bot whose settings these are, if any. */
  botName: string | undefined;
  icon: string | null;
  name: string;
  plan: string;
  /** Where "switch server" leads. */
  serverList: string;
}>;

/** On, off, or not in this server's plan: a dot or a lock after the page's name. */
function SectionStatus({ state }: Readonly<{ state: ModuleSwitchState | undefined }>) {
  if (state === undefined) {
    return null;
  }

  if (!state.available) {
    return <Icon name="lock" label="Not in this plan" className="ml-auto size-3.5 text-faint" />;
  }

  return (
    <span
      title={state.enabled ? "On" : "Off"}
      className={`ml-auto size-1.5 shrink-0 rounded-full ${
        state.enabled ? "bg-success shadow-[0_0_8px_var(--color-success)]" : "bg-on-surface/20"
      }`}
    />
  );
}

/**
 * The server's navigation: the server switcher, then every settings page grouped as in
 * sections.ts, each with its module's state. A column on large screens, a scrolling row below.
 */
export function ServerSidebar({
  scope,
  server,
  states,
}: Readonly<{ scope: Scope; server: SidebarServer; states: readonly ModuleSwitchState[] }>) {
  const current = useCurrentSection(scope);
  const base = scopeBase(scope);

  return (
    <aside className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto lg:[scrollbar-width:thin]">
      <Link
        href={server.serverList}
        title="Switch server"
        className="glass m3-card morph-trigger flex items-center gap-3 p-2.5 pr-3.5 hover:brightness-110"
      >
        {server.icon === null ? (
          <span className="bg-gradient grid size-11 shrink-0 place-items-center rounded-[14px] font-extrabold text-on-primary">
            {server.name.slice(0, 2)}
          </span>
        ) : (
          <Image
            src={server.icon}
            alt=""
            width={44}
            height={44}
            className="size-11 rounded-[14px]"
          />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold">{server.name}</span>
          <span className="block truncate text-xs text-faint">
            {server.botName === undefined ? `${server.plan} plan` : `${server.botName} · Custom`}
          </span>
        </span>
        <Icon name="expandMore" className="size-5 text-muted" />
      </Link>

      <nav
        aria-label="Server settings"
        className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0"
      >
        {sectionGroups.map((group) => (
          <div key={group.label} className="contents lg:block">
            {group.label !== "Overview" && (
              <p className="label mt-4 mb-1.5 hidden px-3 text-faint uppercase lg:block">
                {group.label}
              </p>
            )}
            {group.sections.map((section) => {
              const selected = section === current;
              const state = states.find((candidate) => candidate.moduleId === section.moduleId);

              return (
                <Link
                  key={section.href}
                  href={`${base}${section.href}`}
                  aria-current={selected ? "page" : undefined}
                  className={`side-item relative flex h-10 shrink-0 items-center gap-3 rounded-m3-md px-3 text-sm font-semibold transition-colors ${
                    selected
                      ? "bg-[linear-gradient(90deg,rgb(255_154_208_/_0.16),rgb(185_162_255_/_0.06))] text-on-surface"
                      : "text-muted hover:bg-on-surface/5 hover:text-on-surface"
                  }`}
                >
                  <Icon
                    name={section.href === "" ? "dashboard" : section.icon}
                    className={`size-[18px] ${selected ? "text-primary" : ""}`}
                  />
                  {section.href === "" ? "Overview" : section.label}
                  <span className="hidden lg:contents">
                    <SectionStatus state={state} />
                  </span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
  );
}

/**
 * "Jump to a setting": a search over every settings page, opened with the button or Ctrl+K
 * (Cmd+K on a Mac). Enter opens the first match.
 */
export function QuickJump({ scope }: Readonly<{ scope: Scope }>) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const matches = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return sections.filter((section) =>
      `${section.label} ${section.description}`.toLocaleLowerCase().includes(needle),
    );
  }, [query]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setQuery("");
        dialog.current?.showModal();
      }
    }

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  function open(section: Section) {
    dialog.current?.close();
    router.push(`${scopeBase(scope)}${section.href}`);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setQuery("");
          dialog.current?.showModal();
        }}
        className="flex h-10 items-center gap-2.5 rounded-full bg-on-surface/5 pr-2 pl-3.5 text-sm text-faint shadow-edge hover:text-muted sm:w-72"
      >
        <Icon name="search" className="size-[18px]" />
        <span className="hidden sm:inline">Jump to a setting</span>
        <kbd className="ml-auto hidden rounded-md bg-on-surface/8 px-1.5 py-0.5 font-sans text-[0.7rem] font-semibold sm:inline">
          Ctrl K
        </kbd>
      </button>

      <dialog
        ref={dialog}
        aria-label="Jump to a setting"
        onClick={(event) => {
          if (event.target === dialog.current) {
            dialog.current.close();
          }
        }}
        className="glass m-auto mt-[12vh] w-[min(36rem,calc(100%-2rem))] rounded-m3-xl p-0 text-on-surface backdrop:bg-black/60 backdrop:backdrop-blur-sm"
      >
        <form
          method="dialog"
          onSubmit={(event) => {
            event.preventDefault();
            const first = matches[0];
            if (first !== undefined) {
              open(first);
            }
          }}
          className="flex items-center gap-3 border-b border-white/8 px-5"
        >
          <Icon name="search" className="size-5 text-faint" />
          <input
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
            placeholder="Moderation, welcome card, log channel…"
            aria-label="Search the settings"
            className="h-14 min-w-0 flex-1 bare-input bg-transparent outline-none placeholder:text-faint"
          />
          <kbd className="rounded-md bg-on-surface/8 px-1.5 py-0.5 text-[0.7rem] font-semibold text-faint">
            Esc
          </kbd>
        </form>
        <ul className="max-h-[50vh] overflow-y-auto p-2">
          {matches.map((section) => (
            <li key={section.href}>
              <button
                type="button"
                onClick={() => {
                  open(section);
                }}
                className="flex w-full items-center gap-3 rounded-m3-lg px-3 py-2.5 text-left hover:bg-on-surface/6 focus-visible:bg-on-surface/6"
              >
                <span className="icon-tile-on tile-lavender grid size-9 shrink-0 place-items-center rounded-[11px]">
                  <Icon
                    name={section.href === "" ? "dashboard" : section.icon}
                    className="size-5"
                  />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">
                    {section.href === "" ? "Overview" : section.label}
                  </span>
                  <span className="block truncate text-xs text-faint">{section.description}</span>
                </span>
              </button>
            </li>
          ))}
          {matches.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-faint">No setting matches.</li>
          )}
        </ul>
      </dialog>
    </>
  );
}

/** "Servers / <server> / <page>" above the content. */
export function Breadcrumbs({ scope, server }: Readonly<{ scope: Scope; server: SidebarServer }>) {
  const current = useCurrentSection(scope);

  return (
    <p className="flex min-w-0 items-center gap-1.5 text-sm text-faint">
      <Link href={server.serverList} className="hover:text-on-surface">
        {server.botName ?? "Servers"}
      </Link>
      <span aria-hidden>/</span>
      <Link href={scopeBase(scope)} className="truncate font-semibold text-on-surface">
        {server.name}
      </Link>
      {current !== undefined && current.href !== "" && (
        <>
          <span aria-hidden>/</span>
          <span className="truncate">{current.label}</span>
        </>
      )}
    </p>
  );
}

/**
 * The header of a settings page and its content. The header carries the module's switch. While
 * the module is off, its settings stay visible but greyed out and locked, so nothing is changed
 * by accident. The overview has its own header.
 */
export function ModuleFrame({
  children,
  scope,
  states,
  toggleAction,
}: Readonly<{
  children: ReactNode;
  scope: Scope;
  states: readonly ModuleSwitchState[];
  toggleAction: (formData: FormData) => Promise<void>;
}>) {
  const current = useCurrentSection(scope);
  const state =
    current?.moduleId === undefined
      ? undefined
      : states.find((candidate) => candidate.moduleId === current.moduleId);
  const off = state !== undefined && !state.enabled;
  // Settings pages sit on one glass panel; the overview lays out its own panels.
  const panel = current?.href !== "";

  return (
    <>
      {current !== undefined && current.href !== "" && (
        <header
          key={current.href}
          className="glass page-enter relative flex flex-wrap items-center gap-4 overflow-hidden rounded-m3-xl-inc p-5 sm:p-6"
        >
          {/* The cat's orbit ring, passing behind the header, as on the overview. */}
          <span
            aria-hidden
            className="pointer-events-none absolute -right-20 -bottom-40 h-56 w-[26rem] -rotate-12 rounded-[50%] border-2 border-tertiary/15"
          />
          <span
            className={`shape-cookie9 relative grid size-14 shrink-0 place-items-center transition-colors ${
              off ? "icon-tile-off" : "icon-tile-on"
            }`}
          >
            <Icon name={current.icon} className="size-7" />
          </span>
          <div className="relative min-w-0 flex-1">
            <h1 className="display text-[clamp(2.2rem,4vw,2.8rem)]">
              {current.label}
              <span className="text-primary">.</span>
            </h1>
            <p className="mt-1.5 text-sm text-muted">{current.description}</p>
          </div>
          {state?.available === true ? (
            <form
              action={toggleAction}
              className="relative flex items-center gap-3 rounded-full bg-on-surface/5 py-1.5 pr-1.5 pl-4 shadow-edge"
            >
              <input type="hidden" name="guildId" value={scope.guildId} />
              <input type="hidden" name="botId" value={scope.botId ?? ""} />
              <input type="hidden" name="moduleId" value={state.moduleId} />
              <input type="hidden" name="enabled" value={String(!state.enabled)} />
              <input type="hidden" name="returnTo" value={current.href} />
              <span
                className={`flex items-center gap-2 text-sm font-semibold ${state.enabled ? "text-success" : "text-muted"}`}
              >
                <span
                  className={`size-1.5 rounded-full ${state.enabled ? "bg-success shadow-[0_0_8px_var(--color-success)]" : "bg-faint"}`}
                />
                {state.enabled ? "Running" : "Off"}
              </span>
              <FormSwitch label={`${current.label} module`} on={state.enabled} />
            </form>
          ) : (
            state !== undefined && (
              <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-tertiary/12 px-3 text-xs font-semibold text-tertiary">
                <Icon name="lock" className="size-3.5" />
                Not in this plan
              </span>
            )
          )}
        </header>
      )}

      {off && (
        <p className="flex items-center gap-3 rounded-m3-lg bg-surface px-4 py-3 text-sm text-muted shadow-edge">
          <Icon name="powerSettingsNew" className="size-5 shrink-0" />
          This module is off, so LunaEcho ignores these settings. They are kept; switch the module
          on to change them.
        </p>
      )}

      {/* A disabled fieldset locks every control inside, including buttons and the menus. */}
      <fieldset
        disabled={off}
        aria-disabled={off}
        className={`m-0 flex min-w-0 flex-col border-0 p-0 transition-[opacity,filter] ${
          off ? "opacity-50 saturate-50" : ""
        }`}
      >
        <div
          key={current?.href ?? "page"}
          className={`page-enter flex min-w-0 flex-col ${panel ? "gap-4" : "gap-8"}`}
        >
          {children}
        </div>
      </fieldset>
    </>
  );
}
