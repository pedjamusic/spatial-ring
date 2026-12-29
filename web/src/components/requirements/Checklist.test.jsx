import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Checklist from "./Checklist";

// api.js needs a browser's window when imported, and static rendering sends no requests.
vi.mock("./requirementsApi", () => ({ requirementsApi: {} }));

const item = (id, name, quantity, out = 0, back = 0) => ({
  id,
  name,
  make: null,
  model: null,
  shelf: "B2",
  quantity,
  out,
  back,
});
const render = (...storages) =>
  renderToStaticMarkup(<Checklist eventId="e" initialSheet={{ storages, shortages: [], hasGearWindow: true }} />);
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const all = (html, tag) => [...html.matchAll(new RegExp(`<${tag}[ >].*?</${tag}>`, "g"))].map((match) => text(match[0]));
const selectedTab = (html) => text(html.match(/<div[^>]*aria-selected="true"[^>]*>.*?<\/div>/)[0]);

describe("Checklist", () => {
  it("opens on Load-out while something is still to go, in the given order", () => {
    // Deliberately out of alphabetical order.
    const html = render(
      { id: "z", name: "Zagreb", items: [item("z", "Zoom", 4, 2), item("a", "Amp", 1, 1)] },
      { id: null, name: null, items: [item("t", "Truss", 3)] },
    );
    expect(selectedTab(html)).toBe("Load-out");
    expect(all(html, "h2")).toEqual(["Zagreb", "Unknown location"]);
    expect(all(html, "li")).toEqual(["Zoom B2 2 of 4 ±", "Amp B2 × 1", "Truss B2 × 3 ±"]);
    expect(text(html)).toContain("1 of 3 ticked");
    expect(text(html)).not.toContain("never ticked out");
  });

  it("opens on Load-in as soon as anything is back, even with gear still to go", () => {
    const html = render({ id: "s", name: "Hall", items: [item("a", "Amp", 2, 2, 1), item("t", "Truss", 3)] });
    expect(selectedTab(html)).toBe("Load-in");
    expect(all(html, "li")).toEqual(["Amp B2 1 of 2 ±"]);
  });

  it("offers a closed counter only on rows with more than one unit", () => {
    const html = render({ id: "s", name: "Hall", items: [item("a", "Amp", 1), item("m", "SM58", 4)] });
    const buttons = html.match(/<button[^>]*aria-label="Set how many of [^>]*>/g);
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toContain('aria-label="Set how many of SM58"');
    expect(buttons[0]).toContain('aria-expanded="false"');
  });

  it("says there is nothing to tick without items", () => {
    expect(text(render())).toBe("Nothing to tick yet. Reserve gear on the event page.");
  });
});
