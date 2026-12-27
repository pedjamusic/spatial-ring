import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PullSheet from "./PullSheet";

const CABLES = 12;
const SUBSTITUTES = 2;
const SHORT = 3;

const asset = (id, name) => ({ id, name, make: null, model: null });
const item = (id, name, over = {}) => ({
  ...asset(id, name),
  quantity: 1,
  shelf: "A1",
  department: "Audio",
  overbooked: false,
  substituteFor: [],
  ...over,
});
const sheet = (over = {}) => ({ storages: [], shortages: [], hasGearWindow: true, ...over });

// Deliberately out of alphabetical order: the component must keep what it is given.
const STORAGES = [
  {
    id: "s2",
    name: "Zagreb",
    items: [
      item("z", "Zoom recorder", { quantity: CABLES, shelf: "B2" }),
      item("a", "Beta58", {
        make: "Shure",
        model: "B58",
        substituteFor: [{ asset: asset("sm58", "SM58"), quantity: SUBSTITUTES }],
      }),
    ],
  },
  { id: null, name: null, items: [item("t", "Truss", { shelf: null, department: null })] },
];

const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const all = (html, tag) => [...html.matchAll(new RegExp(`<${tag}[ >].*?</${tag}>`, "g"))].map((match) => match[0]);
const rows = (html) => all(html, "tr").map((row) => [...row.matchAll(/<(t[hd])[ >].*?<\/\1>/g)].map((cell) => text(cell[0])));
const render = (data) => renderToStaticMarkup(<PullSheet sheet={data} />);

describe("PullSheet", () => {
  it("shows storages and items in the given order under the six columns", () => {
    const html = render(sheet({ storages: STORAGES }));
    expect(all(html, "h2").map(text)).toEqual(["Zagreb", "Unknown location"]);
    expect(rows(html)).toEqual([
      ["Out", "Qty", "Item", "Shelf", "Department", "Back"],
      ["", String(CABLES), "Zoom recorder", "B2", "Audio", ""],
      ["", "1", `Beta58 (Shure B58) ${SUBSTITUTES} for SM58`, "A1", "Audio", ""],
      ["Out", "Qty", "Item", "Shelf", "Department", "Back"],
      ["", "1", "Truss", "-", "-", ""],
    ]);
  });

  it("lists shortages with and without notes", () => {
    const html = render(
      sheet({
        shortages: [
          { id: "1", category: { id: "c", name: "Vocal dynamic" }, asset: null, quantity: SHORT, notes: null },
          { id: "2", category: null, asset: asset("sm58", "SM58"), quantity: 1, notes: "hire from Ana" },
        ],
      }),
    );
    expect(all(html, "h2").map(text)).toEqual(["Source / hire"]);
    expect(all(html, "li").map(text)).toEqual([`${SHORT} × Vocal dynamic`, "1 × SM58 · hire from Ana"]);
  });

  it("warns about the overbooked items only", () => {
    const storages = [{ id: "s", name: "Hall", items: [item("a", "Mixer", { overbooked: true }), item("b", "Cable")] }];
    const [warning] = all(render(sheet({ storages })), "p").map(text);
    expect(warning).toMatch(/^Overbooked: Mixer\. More is reserved than is free/);
    expect(warning).not.toContain("Cable");
  });

  it("has no warning, no shortage heading and no missing-date note when all is well", () => {
    const seen = text(render(sheet({ storages: STORAGES })));
    expect(seen).not.toContain("Overbooked");
    expect(seen).not.toContain("Source / hire");
    expect(seen).not.toContain("could not be checked");
  });

  it("says overbooking was not checked when the event lacks a date", () => {
    const seen = text(render(sheet({ storages: STORAGES, hasGearWindow: false })));
    expect(seen).toContain("This event is missing a start or end date, so overbooking could not be checked.");
  });

  it("says there is nothing to pull when the sheet is empty", () => {
    expect(text(render(sheet({ hasGearWindow: false })))).toBe(
      "Nothing to pull yet. Add requirements on the event page.",
    );
  });
});
