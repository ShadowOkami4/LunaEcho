import { lunaEchoVersion, moduleCatalog, planCatalog } from "@lunaecho/core";
import Image from "next/image";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";

import { Icon, type IconName } from "@/components/icon";
import { delay } from "@/lib/motion";
import { getActiveSession } from "@/lib/session";

import { sectionGroups } from "./servers/[guildId]/sections";

const moduleCount = moduleCatalog.length;
const numberWords = [
  "Zero",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
];
const cloudModules: ReadonlySet<string> = new Set(planCatalog.cloud.capabilities);
const tiles = ["tile-pink", "tile-lavender", "tile-sky"] as const;

/** The sidebar's groups, as shown signed out: every module, marked when Cloud does not include it. */
const moduleGroups = sectionGroups
  .filter((group) => group.sections.some((section) => section.moduleId !== undefined))
  .map((group) => ({
    label: group.label,
    modules: group.sections.flatMap((section) =>
      section.moduleId === undefined
        ? []
        : [{ cloud: cloudModules.has(section.moduleId), icon: section.icon, label: section.label }],
    ),
  }));

const plans: readonly Readonly<{
  icon: IconName;
  label: string;
  name: string;
  points: readonly string[];
  tile: string;
}>[] = [
  {
    icon: "groupAdd",
    label: "free · managed",
    name: "Cloud",
    points: [
      `${cloudModules.size} community modules`,
      "The shared LunaEcho bot",
      "Nothing to install",
    ],
    tile: "tile-sky",
  },
  {
    icon: "smartDisplay",
    label: "paid · managed",
    name: "Custom",
    points: [
      `All ${moduleCount} modules, with music and giveaways`,
      "Your own bot name and avatar",
      "Full ticket transcripts",
    ],
    tile: "tile-pink",
  },
  {
    icon: "dns",
    label: "free · your server",
    name: "Self-Hosted",
    points: [`All ${moduleCount} modules, no limits`, "Docker Compose", "Open source (AGPL-3.0)"],
    tile: "tile-lavender",
  },
];

const features: readonly Readonly<{ icon: IconName; text: string; tile: string; title: string }>[] =
  [
    {
      icon: "dashboard",
      text: "Switch each module on per server. One that is off keeps its settings.",
      tile: "tile-pink",
      title: `${numberWords[moduleCount] ?? moduleCount} modules`,
    },
    {
      icon: "shield",
      text: "AutoMod profiles, warnings, cases, and logs in one place.",
      tile: "tile-lavender",
      title: "Safety first",
    },
    {
      icon: "wavingHand",
      text: "Design welcome cards and verification with a live preview.",
      tile: "tile-sky",
      title: "Warm welcomes",
    },
    {
      icon: "smartDisplay",
      text: "Custom runs LunaEcho under your own bot's name and avatar.",
      tile: "tile-pink",
      title: "Your own bot",
    },
  ];

const steps = ["Sign in with Discord", "Pick a server", "Turn on modules", "Done, it's live"];

/** A few rows of the module list, drawn for the preview beside the sign-in. */
const previewModules: readonly Readonly<{
  icon: IconName;
  label: string;
  on: boolean;
  tile: string;
}>[] = [
  { icon: "shield", label: "Moderation", on: true, tile: "tile-pink" },
  { icon: "wavingHand", label: "Welcome", on: true, tile: "tile-lavender" },
  { icon: "militaryTech", label: "Levels", on: true, tile: "tile-sky" },
  { icon: "confirmationNumber", label: "Tickets", on: false, tile: "" },
];

/** How many modules the preview shows as on: most of them, as on a well set up server. */
const previewOn = Math.max(1, moduleCount - 4);

/** A picture of the dashboard, not a working part of it. */
function Preview() {
  return (
    <div
      aria-hidden
      className="relative mx-auto h-[30rem] w-full max-w-xl select-none sm:h-[34rem]"
    >
      <Image
        src="/lunaecho-logo.svg"
        alt=""
        width={220}
        height={220}
        unoptimized
        priority
        className="float-slow absolute -top-2 right-0 w-36 drop-shadow-[0_20px_50px_rgb(185_162_255_/_0.35)] sm:w-52"
      />

      <span
        className="rise bg-gradient glow absolute top-6 left-[38%] rotate-[4deg] rounded-full px-3.5 py-1.5 text-xs font-bold text-on-primary sm:text-sm"
        style={delay(900)}
      >
        Welcome card saved ✓
      </span>

      <div
        className="preview-card rise absolute top-20 left-0 w-[min(25rem,88%)] -rotate-3 p-4"
        style={delay(200)}
      >
        <p className="mb-2 flex items-center justify-between text-sm font-semibold">
          Modules
          <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-success/12 px-2.5 text-xs text-success">
            <span className="size-1.5 rounded-full bg-success shadow-[0_0_8px_var(--color-success)]" />
            {previewOn} running
          </span>
        </p>
        {previewModules.map((module) => (
          <p
            key={module.label}
            className="flex items-center gap-3 border-t border-white/6 py-2 text-sm font-semibold"
          >
            <span
              className={`grid size-8 place-items-center rounded-[10px] ${module.on ? `icon-tile-on ${module.tile}` : "icon-tile-off"}`}
            >
              <Icon name={module.icon} className="size-[18px]" />
            </span>
            <span className="flex-1">{module.label}</span>
            <span className="m3-switch scale-90" data-on={module.on} />
          </p>
        ))}
      </div>

      <div
        className="preview-card rise absolute top-[19rem] right-0 flex w-60 rotate-[2.5deg] items-center gap-4 p-4 sm:top-80"
        style={delay(500)}
      >
        <span
          className="ring-progress size-16 shrink-0"
          style={{ "--value": previewOn / moduleCount } as CSSProperties}
        />
        <span>
          <span className="display text-gradient block text-5xl">
            {previewOn}/{moduleCount}
          </span>
          <span className="text-xs text-faint">modules on</span>
        </span>
      </div>

      <div
        className="preview-card rise absolute bottom-0 left-6 flex w-[min(21rem,85%)] rotate-[1.5deg] items-center gap-3 p-4"
        style={delay(700)}
      >
        <span className="icon-tile-on tile-pink grid size-9 shrink-0 place-items-center rounded-[11px]">
          <Icon name="shield" className="size-5" />
        </span>
        <span>
          <span className="block text-sm font-semibold">AutoMod blocked an invite link</span>
          <span className="text-xs text-muted">spam_bot · timed out for 10 min</span>
        </span>
      </div>
    </div>
  );
}

export default async function HomePage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ error?: string }> }>) {
  if ((await getActiveSession()) !== undefined) {
    redirect("/servers");
  }

  const { error } = await searchParams;

  return (
    <div className="flex flex-col gap-6">
      <section className="grid items-center gap-10 pt-6 pb-4 lg:grid-cols-[1fr_1.05fr] lg:pt-14">
        <div className="flex flex-col items-start">
          <span className="rise inline-flex items-center gap-2 rounded-full bg-on-surface/5 py-1.5 pr-3.5 pl-1.5 text-sm font-medium text-muted shadow-edge">
            <span className="bg-gradient rounded-full px-2 py-0.5 text-xs font-bold text-on-primary">
              {lunaEchoVersion}
            </span>
            Cloud and Custom are live
          </span>
          <h1 className="display rise mt-6 text-[clamp(3.6rem,8.5vw,6.6rem)]" style={delay(80)}>
            Your server,
            <br />
            <span className="text-gradient">under the stars.</span>
          </h1>
          <p className="rise mt-5 max-w-xl text-lg text-muted" style={delay(160)}>
            One bot for moderation, welcomes, levels, tickets, music, and more. Turn on what your
            community needs and set it up here in minutes.
          </p>

          {error === "login" && (
            <p
              role="alert"
              className="mt-6 flex items-center gap-3 rounded-m3-lg bg-danger-container px-4 py-3 text-sm text-on-danger-container"
            >
              <Icon name="error" className="size-5" />
              The Discord login did not complete. Please try again.
            </p>
          )}

          <div className="rise mt-8 flex flex-wrap gap-3" style={delay(240)}>
            <a
              href="/api/auth/login"
              className="m3-button bg-gradient glow inline-flex h-13 items-center gap-3 px-7 font-semibold text-on-primary hover:brightness-110"
            >
              <Icon name="login" className="size-5" />
              Continue with Discord
            </a>
            <a
              href="https://shadowokami.com/LunaEcho"
              className="m3-button inline-flex h-13 items-center gap-2 bg-on-surface/6 px-6 font-semibold shadow-[inset_0_0_0_1px_rgb(255_255_255_/_0.12)]"
            >
              What is LunaEcho?
              <Icon name="openInNew" className="size-[18px] text-muted" />
            </a>
          </div>

          <ul
            className="rise mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-faint"
            style={delay(320)}
          >
            <li className="flex items-center gap-2">
              <Icon name="lock" className="size-4 text-tertiary" />
              Never sees your password
            </li>
            <li className="flex items-center gap-2">
              <Icon name="bolt" className="size-4 text-tertiary" />
              Changes apply in seconds
            </li>
            <li className="flex items-center gap-2">
              <Icon name="stars" className="size-4 text-tertiary" />
              Open source
            </li>
          </ul>
        </div>

        <Preview />
      </section>

      <section
        id="features"
        aria-label="Features"
        className="grid scroll-mt-28 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        {features.map((feature, index) => (
          <article
            key={feature.title}
            style={delay(400 + index * 60)}
            className="glass m3-card rise flex flex-col gap-3 p-6"
          >
            <span
              className={`icon-tile-on ${feature.tile} grid size-11 place-items-center rounded-[14px]`}
            >
              <Icon name={feature.icon} className="size-6" />
            </span>
            <h2 className="display mt-2 text-[1.75rem]">{feature.title}</h2>
            <p className="text-sm text-muted">{feature.text}</p>
          </article>
        ))}
      </section>

      <section
        id="modules"
        aria-labelledby="modules-title"
        className="glass m3-card flex scroll-mt-28 flex-col gap-6 p-6 sm:p-8"
      >
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="label text-tertiary uppercase">Every module</p>
            <h2 id="modules-title" className="display mt-1 text-[clamp(2.2rem,4vw,3rem)]">
              Turn on only what you need<span className="text-primary">.</span>
            </h2>
          </div>
          <p className="flex items-center gap-2 text-xs text-faint">
            <Icon name="lock" className="size-3.5 text-tertiary" />
            Custom and Self-Hosted only
          </p>
        </header>
        <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
          {moduleGroups.map((group, groupIndex) => (
            <div key={group.label} className="flex flex-col gap-2.5">
              <p className="label text-xs text-faint uppercase">{group.label}</p>
              <ul className="flex flex-wrap gap-2">
                {group.modules.map((module, index) => (
                  <li
                    key={module.label}
                    className={`inline-flex h-10 items-center gap-2 rounded-full bg-on-surface/4 pr-4 pl-1.5 text-sm font-semibold shadow-edge ${
                      module.cloud ? "" : "shadow-[inset_0_0_0_1px_rgb(255_154_208_/_0.35)]"
                    }`}
                  >
                    <span
                      className={`icon-tile-on ${tiles[(groupIndex + index) % tiles.length]} grid size-7 place-items-center rounded-full`}
                    >
                      <Icon name={module.icon} className="size-4" />
                    </span>
                    {module.label}
                    {!module.cloud && <Icon name="lock" className="size-3.5 text-tertiary" />}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="plans-title" className="flex flex-col gap-4">
        <h2 id="plans-title" className="sr-only">
          Ways to run LunaEcho
        </h2>
        <div className="grid gap-3.5 lg:grid-cols-3">
          {plans.map((plan, index) => (
            <article
              key={plan.name}
              style={delay(index * 60)}
              className={`glass m3-card rise flex flex-col gap-4 p-6 ${index === 1 ? "glass-lit" : ""}`}
            >
              <div className="flex items-center gap-3.5">
                <span
                  className={`icon-tile-on ${plan.tile} shape-cookie9 grid size-12 shrink-0 place-items-center`}
                >
                  <Icon name={plan.icon} className="size-6" />
                </span>
                <div>
                  <p className="label text-xs text-faint uppercase">{plan.label}</p>
                  <h3 className="display text-[2rem]">
                    {plan.name}
                    <span className="text-primary">.</span>
                  </h3>
                </div>
              </div>
              <ul className="flex flex-col gap-2 text-sm text-muted">
                {plan.points.map((point) => (
                  <li key={point} className="flex items-center gap-2.5">
                    <Icon name="checkCircle" className="size-4 shrink-0 text-success" />
                    {point}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section
        aria-label="How it works"
        className="glass m3-card flex flex-wrap items-center justify-between gap-5 px-7 py-5"
      >
        <ol className="flex flex-wrap gap-x-8 gap-y-3">
          {steps.map((step, index) => (
            <li key={step} className="flex items-center gap-2.5 text-sm font-semibold text-muted">
              <span className="bg-gradient grid size-7 place-items-center rounded-full text-xs font-bold text-on-primary">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
        <p className="text-xs text-faint">
          LunaEcho reads only your username, avatar, and server list.
        </p>
      </section>
    </div>
  );
}
