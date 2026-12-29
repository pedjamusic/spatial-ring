import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import Checklist from "./Checklist";

// api.js needs a browser's window when imported, and static rendering sends no requests.
vi.mock("./requirementsApi", () => ({ requirementsApi: {} }));
// So does lib/auth.js.
vi.mock("../../lib/auth", () => ({ getToken: () => null }));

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
const renderRecord = (storages, ticks, stalled, loginNeeded) => {
  const checklist = { sheet: { storages, shortages: [], hasGearWindow: true }, ticks };
  return renderToStaticMarkup(
    <MemoryRouter>
      <Checklist eventId="e" checklist={checklist} stalled={stalled} loginNeeded={loginNeeded} />
    </MemoryRouter>,
  );
};
const render = (...storages) => renderRecord(storages, {}, false);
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

  it("counts a waiting tick as done on this phone, on both tabs", () => {
    const ticks = { m: { out: { quantity: 4, seen: 0, sent: [4] } } };
    const hall = (other) => [{ id: "s", name: "Hall", items: [item("m", "SM58", 4), other] }];

    const loadOut = renderRecord(hall(item("t", "Truss", 3)), ticks, true);
    expect(selectedTab(loadOut)).toBe("Load-out");
    expect(all(loadOut, "li")).toEqual(["SM58 B2 × 4 Waiting ±", "Truss B2 × 3 ±"]);
    expect(text(loadOut)).toContain("1 of 2 ticked 1 waiting to send");

    const loadIn = renderRecord(hall(item("a", "Amp", 2, 2, 1)), ticks, true);
    expect(selectedTab(loadIn)).toBe("Load-in");
    expect(all(loadIn, "li")).toEqual(["SM58 B2 × 4 ±", "Amp B2 1 of 2 ±"]);
    expect(text(loadIn)).toContain("1 waiting to send");
  });

  it("says on one tab that a tick was refused on the other", () => {
    const ticks = { m: { out: { quantity: 4, refused: true } } };
    const items = [item("m", "SM58", 4), item("a", "Amp", 2, 2, 1)];
    const html = renderRecord([{ id: "s", name: "Hall", items }], ticks, false);
    expect(selectedTab(html)).toBe("Load-in");
    expect(text(html)).toContain("0 of 2 ticked 1 not saved on Load-out");
  });

  it("asks for a login, with the number of ticks waiting to be sent", () => {
    const hall = [{ id: "s", name: "Hall", items: [item("m", "SM58", 4), item("t", "Truss", 3)] }];
    const tick = { out: { quantity: 3, seen: 0, sent: [] } };

    const two = renderRecord(hall, { m: tick, t: tick }, true, true);
    expect(text(two)).toContain("Log in to send 2 ticks Log in");
    expect(two).toContain('href="/login"');
    expect(text(renderRecord(hall, { m: tick }, true, true))).toContain("Log in to send 1 tick Log in");
    expect(text(renderRecord(hall, {}, false, true))).toContain("Log in to update the list Log in");
    expect(text(renderRecord(hall, { m: tick }, true, false))).not.toContain("Log in");
  });

  it("says there is nothing to tick without items", () => {
    expect(text(render())).toBe("Nothing to tick yet. Reserve gear on the event page.");
  });
});
