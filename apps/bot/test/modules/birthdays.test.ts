import { describe, expect, it } from "vitest";

import {
  birthdayIds,
  createBirthdayPanel,
  formatBirthday,
} from "../../src/modules/birthdays/birthdays-module.js";

describe("birthday panel", () => {
  it("offers setting and removing a birthday without pinging anyone", () => {
    const panel = createBirthdayPanel();
    const json = JSON.stringify(panel.components.map((component) => component.toJSON()));

    expect(json).toContain(birthdayIds.set);
    expect(json).toContain(birthdayIds.remove);
    expect(panel.allowedMentions).toEqual({ parse: [] });
  });

  it("writes dates the way members read them", () => {
    expect(formatBirthday(2, 29)).toBe("29 February");
    expect(formatBirthday(12, 1)).toBe("1 December");
  });
});
