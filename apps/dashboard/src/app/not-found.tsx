import Image from "next/image";
import Link from "next/link";

import { Icon } from "@/components/icon";

export default function NotFound() {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
      <Image
        src="/lunaecho-logo.svg"
        alt=""
        width={120}
        height={120}
        unoptimized
        className="float-slow drop-shadow-[0_16px_40px_rgb(185_162_255_/_0.35)]"
      />
      <h1 className="display text-5xl">
        Lost in <span className="text-gradient">space.</span>
      </h1>
      <p className="text-muted">
        This page does not exist, or you cannot manage LunaEcho in that server.
      </p>
      <Link
        href="/servers"
        className="m3-button bg-gradient glow inline-flex h-10 items-center gap-2 px-5 text-sm font-semibold text-on-primary hover:brightness-110"
      >
        <Icon name="arrowBack" className="-ml-1 size-[18px]" />
        Back to servers
      </Link>
    </section>
  );
}
