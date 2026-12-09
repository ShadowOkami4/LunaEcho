import { lunaEchoVersion } from "@lunaecho/core";

/** Which build of LunaEcho is running; the image stamps it in, local runs leave it empty. */
export type BuildInfo = Readonly<{
  builtAt: Date | undefined;
  /** Short git commit. */
  commit: string | undefined;
  /** The image tag, such as cloud-20261209-7. */
  tag: string | undefined;
  version: string;
}>;

const filled = (value: string | undefined) =>
  value === undefined || value.trim() === "" || value === "unknown" ? undefined : value.trim();

export function readBuildInfo(environment: NodeJS.ProcessEnv = process.env): BuildInfo {
  const date = filled(environment["LUNA_BUILD_DATE"]);
  const builtAt = date === undefined ? undefined : new Date(date);

  return {
    builtAt: builtAt === undefined || Number.isNaN(builtAt.getTime()) ? undefined : builtAt,
    commit: filled(environment["LUNA_BUILD_COMMIT"])?.slice(0, 7),
    tag: filled(environment["LUNA_BUILD_TAG"]),
    version: lunaEchoVersion,
  };
}
