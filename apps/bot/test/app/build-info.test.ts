import { lunaEchoVersion } from "@lunaecho/core";
import { describe, expect, it } from "vitest";

import { readBuildInfo } from "../../src/app/build-info.js";

describe("readBuildInfo", () => {
  it("reads the stamp the image build puts in the environment", () => {
    expect(
      readBuildInfo({
        LUNA_BUILD_COMMIT: "90ad176c0ffee",
        LUNA_BUILD_DATE: "2026-12-09T19:40:00Z",
        LUNA_BUILD_TAG: "cloud-20261209-7",
      }),
    ).toEqual({
      builtAt: new Date("2026-12-09T19:40:00Z"),
      commit: "90ad176",
      tag: "cloud-20261209-7",
      version: lunaEchoVersion,
    });
  });

  it("leaves out what a local run or an unstamped build does not know", () => {
    expect(readBuildInfo({ LUNA_BUILD_COMMIT: "unknown", LUNA_BUILD_DATE: "not a date" })).toEqual({
      builtAt: undefined,
      commit: undefined,
      tag: undefined,
      version: lunaEchoVersion,
    });
  });
});
