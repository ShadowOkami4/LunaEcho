import Image from "next/image";

/** The cat and "LunaEcho", with "Echo" in the logo gradient. */
export function Wordmark({ size = "md" }: Readonly<{ size?: "md" | "sm" }>) {
  const small = size === "sm";

  return (
    <span className="flex items-center gap-2.5">
      <Image
        src="/lunaecho-logo.svg"
        alt=""
        width={small ? 34 : 40}
        height={small ? 34 : 40}
        unoptimized
        priority
        className="drop-shadow-[0_4px_14px_rgb(185_162_255_/_0.35)]"
      />
      <span className={`display ${small ? "text-[1.4rem]" : "text-2xl"}`}>
        Luna<span className="text-gradient">Echo</span>
      </span>
    </span>
  );
}
