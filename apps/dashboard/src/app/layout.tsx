import type { Metadata, Viewport } from "next";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import { Icon } from "@/components/icon";
import { TopNav } from "@/components/top-nav";
import { Wordmark } from "@/components/wordmark";
import { userAvatarUrl } from "@/lib/discord";
import { getActiveSession } from "@/lib/session";

import "./globals.css";

/** Every page depends on the signed-in user, so nothing is rendered at build time. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  description: "Configure LunaEcho for your Discord servers.",
  title: "LunaEcho Dashboard",
};

export const viewport: Viewport = { themeColor: "#0d0b22" };

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const session = await getActiveSession();
  const avatar = session === undefined ? null : userAvatarUrl(session.user);

  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col">
        {/* The top app bar: a floating night-glass pill. */}
        <header className="app-bar sticky top-3.5 z-40 mx-auto mt-3.5 w-[min(84rem,calc(100%-1.5rem))] rounded-full">
          <div className="flex h-15 items-center justify-between gap-3 py-1.5 pr-2 pl-3">
            <Link
              href={session === undefined ? "/" : "/servers"}
              className="flex items-center gap-2.5 rounded-full py-1 pr-2"
            >
              <Wordmark />
              <span className="hidden rounded-full bg-on-surface/6 px-2.5 py-0.5 text-xs font-medium text-faint md:inline">
                Dashboard
              </span>
            </Link>
            {session === undefined ? (
              <div className="flex items-center gap-1">
                <nav aria-label="About LunaEcho" className="hidden items-center gap-1 md:flex">
                  <a
                    href="#features"
                    className="m3-button inline-flex h-10 items-center px-4 text-sm font-semibold text-muted hover:text-on-surface"
                  >
                    Features
                  </a>
                  <a
                    href="https://shadowokami.com/LunaEcho#hosting"
                    className="m3-button inline-flex h-10 items-center px-4 text-sm font-semibold text-muted hover:text-on-surface"
                  >
                    Plans
                  </a>
                  <a
                    href="https://shadowokami.com/LunaEcho"
                    className="m3-button inline-flex h-10 items-center px-4 text-sm font-semibold text-muted hover:text-on-surface"
                  >
                    About
                  </a>
                </nav>
                <a
                  href="/api/auth/login"
                  className="m3-button bg-gradient glow ml-2 inline-flex h-10 items-center gap-2 px-4 text-sm font-semibold text-on-primary hover:brightness-110"
                >
                  <Icon name="login" className="size-[18px]" />
                  Sign in
                </a>
              </div>
            ) : (
              <div className="flex items-center gap-1 sm:gap-2">
                <TopNav />
                <span className="ml-1 hidden items-center gap-2.5 border-l border-white/8 pl-3 sm:flex">
                  {avatar !== null && (
                    <Image
                      src={avatar}
                      alt=""
                      width={32}
                      height={32}
                      className="size-8 rounded-full ring-2 ring-tertiary/30"
                    />
                  )}
                  <span className="max-w-32 truncate text-sm font-semibold">
                    {session.user.globalName ?? session.user.username}
                  </span>
                </span>
                <form action="/api/auth/logout" method="post">
                  <button
                    aria-label="Sign out"
                    title="Sign out"
                    className="m3-button grid size-10 place-items-center text-muted hover:text-on-surface"
                  >
                    <Icon name="logout" className="size-5" />
                  </button>
                </form>
              </div>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[84rem] flex-1 px-4 py-8 sm:px-6">{children}</main>

        <footer className="mt-10 border-t border-white/6 bg-surface-lowest/40">
          <div className="mx-auto flex max-w-[84rem] flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-faint sm:px-6">
            <span className="flex items-center gap-3">
              <Wordmark size="sm" />
              <span>© 2026 ShadowOkami · Open source under AGPL-3.0</span>
            </span>
            <nav aria-label="Legal" className="flex gap-5">
              <a href="https://shadowokami.com/LunaEcho" className="hover:text-on-surface">
                About
              </a>
              <a href="https://shadowokami.com/LunaEcho/Privacy" className="hover:text-on-surface">
                Privacy
              </a>
              <a href="https://shadowokami.com/LunaEcho/Terms" className="hover:text-on-surface">
                Terms
              </a>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
