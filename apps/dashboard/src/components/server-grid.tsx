"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";

import { buttonClass } from "@/app/servers/[guildId]/styles";
import { delay } from "@/lib/motion";

import { Icon } from "./icon";

export type ServerTile = Readonly<{
  /** Where "Open" leads, for servers the bot is in. */
  href: string | undefined;
  icon: string | null;
  id: string;
  /** The invite for servers the bot is not in yet. */
  inviteHref: string;
  inviteLabel: string;
  /** Modules switched on and in total, for servers the bot is in. */
  modules: Readonly<{ enabled: number; total: number }> | undefined;
  members: number | undefined;
  name: string;
}>;

type Filter = "active" | "all" | "missing";

/** Banner colours, picked by server id so each server keeps its own. */
const banners = [
  "linear-gradient(120deg,#3b2a6e,#6c3c7d 60%,#20406b)",
  "linear-gradient(120deg,#1d3d6b,#3a5fa0 60%,#4a3a86)",
  "linear-gradient(120deg,#5a2a55,#8c3f73 60%,#3d2a6b)",
  "linear-gradient(120deg,#26305f,#4b3d8f 55%,#7a3d78)",
  "linear-gradient(120deg,#193f5a,#2f6b8c 55%,#47407e)",
];

function bannerFor(id: string): string {
  const digits = id.slice(-4);
  return banners[Number.parseInt(digits, 10) % banners.length] ?? "";
}

const numberFormat = new Intl.NumberFormat("en");

/** The ring matches the card, so the avatar looks cut out of the banner it overlaps. */
const avatarClass =
  "relative z-10 -mt-8 size-16 shrink-0 rounded-[22px] shadow-[0_0_0_5px_var(--color-surface-low)]";

/**
 * The server icon, or its initials. It stays positioned above the banner: a dimmed banner uses
 * CSS filters, which open a stacking context that would otherwise paint over the avatar.
 */
function ServerAvatar({
  added,
  icon,
  name,
}: Readonly<{ added: boolean; icon: string | null; name: string }>) {
  if (icon !== null) {
    return (
      <Image
        src={icon}
        alt=""
        width={64}
        height={64}
        className={`${avatarClass} bg-surface-highest`}
      />
    );
  }

  return (
    <span
      aria-hidden
      className={`${avatarClass} grid place-items-center text-xl font-extrabold ${
        added ? "bg-gradient text-on-primary" : "bg-surface-highest text-on-surface"
      }`}
    >
      {Array.from(name.trim()).slice(0, 2).join("") || "?"}
    </span>
  );
}

/** The server cards with a search field and All / Active / Not added filters. */
export function ServerGrid({
  missingHint,
  servers,
}: Readonly<{ missingHint: string; servers: readonly ServerTile[] }>) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const active = servers.filter((server) => server.href !== undefined).length;
  const counts: Readonly<Record<Filter, number>> = {
    active,
    all: servers.length,
    missing: servers.length - active,
  };
  const shown = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return servers.filter(
      (server) =>
        (filter === "all" || (filter === "active") === (server.href !== undefined)) &&
        (needle === "" || server.name.toLocaleLowerCase().includes(needle)),
    );
  }, [filter, query, servers]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
        <label className="flex h-11 items-center gap-2.5 rounded-full bg-on-surface/5 px-4 text-sm text-faint shadow-edge focus-within:shadow-[inset_0_0_0_2px_var(--color-tertiary)] sm:w-72">
          <Icon name="search" className="size-[18px]" />
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
            placeholder="Find a server"
            aria-label="Find a server"
            className="bare-input min-w-0 flex-1 bg-transparent text-on-surface outline-none placeholder:text-faint"
          />
        </label>
        <div
          role="group"
          aria-label="Show servers"
          className="inline-flex self-start rounded-full bg-on-surface/5 p-1 shadow-edge sm:self-auto"
        >
          {(
            [
              ["all", "All"],
              ["active", "Active"],
              ["missing", "Not added"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => {
                setFilter(value);
              }}
              className={`m3-button h-9 px-4 text-sm font-semibold ${
                filter === value
                  ? "bg-gradient text-on-primary"
                  : "text-muted hover:text-on-surface"
              }`}
            >
              {label} <span className="opacity-70">{counts[value]}</span>
            </button>
          ))}
        </div>
      </div>

      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((server, index) => {
          const added = server.href !== undefined;

          return (
            <li
              key={server.id}
              style={delay(Math.min(index, 8) * 40)}
              className={`glass m3-card m3-card-interactive rise relative flex flex-col overflow-hidden ${
                added ? "" : "opacity-85"
              }`}
            >
              <div
                aria-hidden
                className={`h-24 ${added ? "" : "brightness-60 grayscale-[.7]"}`}
                style={{ background: bannerFor(server.id) }}
              />
              <div className="flex flex-1 flex-col px-5 pb-5">
                <ServerAvatar added={added} icon={server.icon} name={server.name} />
                <h2 className="mt-3 truncate text-lg font-bold">{server.name}</h2>
                <p className="mt-0.5 flex items-center justify-between gap-3 text-sm text-faint">
                  <span>
                    {server.members === undefined
                      ? "Members unknown"
                      : `${numberFormat.format(server.members)} members`}
                  </span>
                  {added ? (
                    <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-success/12 px-2.5 text-xs font-semibold text-success">
                      <span className="size-1.5 rounded-full bg-success shadow-[0_0_8px_var(--color-success)]" />
                      Active
                    </span>
                  ) : (
                    <span className="inline-flex h-6 items-center rounded-full bg-on-surface/6 px-2.5 text-xs font-semibold text-muted">
                      Not added
                    </span>
                  )}
                </p>
                <div className="mt-auto flex items-center justify-between gap-3 pt-5">
                  {added && server.modules !== undefined ? (
                    <span
                      className="flex gap-1"
                      title={`${server.modules.enabled} of ${server.modules.total} modules on`}
                    >
                      {Array.from({ length: server.modules.total }, (_, slot) => (
                        <span
                          key={slot}
                          className={`h-1.5 w-4 rounded-full ${
                            slot < (server.modules?.enabled ?? 0)
                              ? "bg-gradient"
                              : "bg-on-surface/10"
                          }`}
                        />
                      ))}
                      <span className="sr-only">
                        {server.modules.enabled} of {server.modules.total} modules on
                      </span>
                    </span>
                  ) : (
                    <span className="text-xs text-faint">Not added yet</span>
                  )}
                  {added ? (
                    <Link href={server.href} className={buttonClass("primary")}>
                      Open
                      <Icon name="arrowForward" className="-mr-1 size-[18px]" />
                    </Link>
                  ) : (
                    <a
                      href={server.inviteHref}
                      target="_blank"
                      rel="noreferrer"
                      className={buttonClass("outlined")}
                    >
                      <Icon name="add" className="-ml-1 size-[18px]" />
                      {server.inviteLabel}
                    </a>
                  )}
                </div>
              </div>
            </li>
          );
        })}

        <li className="flex min-h-60 flex-col items-center justify-center gap-2.5 rounded-m3-xl border-[1.5px] border-dashed border-tertiary/30 bg-surface-lowest/40 p-6 text-center">
          <span className="icon-tile-on tile-lavender grid size-13 place-items-center rounded-full">
            <Icon name="add" className="size-6" />
          </span>
          <p className="font-semibold">
            {shown.length === 0 && servers.length > 0 ? "No server matches" : "Missing a server?"}
          </p>
          <p className="max-w-64 text-sm text-faint">{missingHint}</p>
        </li>
      </ul>
    </div>
  );
}
