import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { iconRegistry } from "./icons";
import { getIconByKey } from "./sidebar/iconUtils";

const resources = JSON.parse(
  readFileSync(new URL("../../public/meta/resources.json", import.meta.url), "utf8")
);
const iconKeys = [...new Set(resources.map((r) => r.icon).filter(Boolean))];

describe("iconRegistry", () => {
  it("has resources with icons to check (guards against a vacuous pass)", () => {
    expect(iconKeys.length).toBeGreaterThan(0);
  });

  it.each(iconKeys)("resolves resources.json icon %s to a component", (key) => {
    expect(getIconByKey(key, iconRegistry)).toBeTruthy();
  });
});
