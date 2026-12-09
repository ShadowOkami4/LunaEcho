import type { BotTask } from "@lunaecho/modules";
import { describe, expect, it, vi } from "vitest";

import {
  collectTaskHandlers,
  DuplicateTaskKindError,
  settingsChangedTaskKind,
  type BotModule,
} from "../../src/infrastructure/discord/bot-module.js";

const noop = () => Promise.resolve();

function task(kind: string): BotTask {
  return { attempts: 1, guildId: "guild-1", id: 1, kind, payload: {} };
}

describe("collectTaskHandlers", () => {
  it("collects module tasks and tells every module when settings changed", async () => {
    const invalidateRoles = vi.fn();
    const invalidateLevels = vi.fn();
    const modules: BotModule[] = [
      { invalidate: invalidateRoles, name: "roles", tasks: { "post-role-menu": noop } },
      { invalidate: invalidateLevels, name: "levels" },
    ];

    const handlers = collectTaskHandlers(modules);
    await handlers.get(settingsChangedTaskKind)?.(task(settingsChangedTaskKind));

    expect([...handlers.keys()].sort()).toEqual(["post-role-menu", settingsChangedTaskKind]);
    expect(invalidateRoles).toHaveBeenCalledWith("guild-1");
    expect(invalidateLevels).toHaveBeenCalledWith("guild-1");
  });

  it("rejects two handlers for one task kind", () => {
    expect(() =>
      collectTaskHandlers([
        { name: "roles", tasks: { "post-panel": noop } },
        { name: "tickets", tasks: { "post-panel": noop } },
      ]),
    ).toThrow(DuplicateTaskKindError);
    expect(() =>
      collectTaskHandlers([{ name: "roles", tasks: { [settingsChangedTaskKind]: noop } }]),
    ).toThrow(DuplicateTaskKindError);
  });
});
