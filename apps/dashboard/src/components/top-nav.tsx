"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Icon, type IconName } from "./icon";

const links: readonly Readonly<{ href: string; icon: IconName; label: string }>[] = [
  { href: "/servers", icon: "dns", label: "Servers" },
  { href: "/bots", icon: "smartDisplay", label: "Custom bots" },
];

/** The signed-in destinations in the top bar; the current one is lit. */
export function TopNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Main" className="flex items-center gap-1">
      {links.map((link) => {
        const current = pathname === link.href || pathname.startsWith(`${link.href}/`);

        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={current ? "page" : undefined}
            title={link.label}
            className={`m3-button inline-flex h-10 items-center gap-2 px-3 text-sm font-semibold sm:px-4 ${
              current ? "bg-on-surface/8 text-on-surface" : "text-muted hover:text-on-surface"
            }`}
          >
            <Icon name={link.icon} className="size-5 sm:hidden" />
            <span className="hidden sm:inline">{link.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
