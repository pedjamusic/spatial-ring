import { describe, expect, it } from "vitest";
import {
  DIRECTION,
  checklistStorages,
  mergeTick,
  neverOutCount,
  openingDirection,
  rowState,
  tickQuantity,
  counterRange,
} from "./checklistRules";

const { OUT, BACK } = DIRECTION;
const item = (id, quantity, out = 0, back = 0) => ({ id, quantity, out, back });
const storage = (id, ...items) => ({ id, name: id, items });
const ids = (storages) => storages.map((s) => [s.id, s.items.map((i) => i.id)]);

describe("checklistStorages", () => {
  const storages = [
    storage("z", item("c", 1), item("b", 2, 1), item("a", 1, 1)),
    storage("empty", item("d", 1)),
    storage("y", item("e", 1, 1)),
  ];

  it("lists everything in the given order on load-out", () => {
    expect(ids(checklistStorages(storages, OUT, {}))).toEqual([["z", ["c", "b", "a"]], ["empty", ["d"]], ["y", ["e"]]]);
  });

  it("lists only what went out on load-in and drops storages left empty", () => {
    expect(ids(checklistStorages(storages, BACK, {}))).toEqual([["z", ["b", "a"]], ["y", ["e"]]]);
  });

  it("keeps an item with a refused tick listed when nothing of it is out", () => {
    const ticks = { d: { out: { quantity: 1, refused: true } } };
    expect(ids(checklistStorages(storages, BACK, ticks))).toEqual([["z", ["b", "a"]], ["empty", ["d"]], ["y", ["e"]]]);
  });

  it("lists the same items before and after a waiting untick is saved", () => {
    // "d" was unticked on this phone, so its count is already 0.
    const waiting = { d: { out: { quantity: 0, seen: 1, sent: [] } } };
    expect(ids(checklistStorages(storages, BACK, waiting))).toEqual(ids(checklistStorages(storages, BACK, {})));
  });
});

describe("openingDirection", () => {
  it("is out while anything is still to go", () => {
    expect(openingDirection([storage("s", item("a", 1, 1), item("b", 4, 3))])).toBe(OUT);
  });

  it("is back once all is out, with nothing returned yet", () => {
    expect(openingDirection([storage("s", item("a", 1, 1), item("b", 4, 4))])).toBe(BACK);
  });

  it("is back as soon as anything is back, even with gear still to go", () => {
    expect(openingDirection([storage("s", item("a", 4)), storage("t", item("b", 4, 2, 1))])).toBe(BACK);
  });
});

describe("neverOutCount", () => {
  it("counts items with nothing out, not partly ticked ones", () => {
    expect(neverOutCount([storage("s", item("a", 4), item("b", 4, 1)), storage("t", item("c", 1))])).toBe(2);
  });
});

describe("tickQuantity", () => {
  it("ticks an empty or partly ticked row fully", () => {
    expect(tickQuantity(item("a", 4), OUT)).toBe(4);
    expect(tickQuantity(item("a", 4, 2), OUT)).toBe(4);
    expect(tickQuantity(item("a", 4, 3, 1), BACK)).toBe(3);
  });

  it("unticks a full row", () => {
    expect(tickQuantity(item("a", 4, 4), OUT)).toBe(0);
    expect(tickQuantity(item("a", 4, 3, 3), BACK)).toBe(0);
  });
});

describe("counterRange", () => {
  it("counts out from what is back to what is reserved, starting at the stored count or all", () => {
    expect(counterRange(item("a", 4), OUT)).toEqual({ min: 0, max: 4, start: 4 });
    expect(counterRange(item("a", 4, 3, 1), OUT)).toEqual({ min: 1, max: 4, start: 3 });
  });

  it("counts back from nothing to what is out, starting at the stored count or all", () => {
    expect(counterRange(item("a", 4, 3), BACK)).toEqual({ min: 0, max: 3, start: 3 });
    expect(counterRange(item("a", 4, 3, 1), BACK)).toEqual({ min: 0, max: 3, start: 1 });
  });
});

describe("rowState", () => {
  const local = item("a", 4, 1);
  const waiting = { quantity: 1, seen: 0, sent: [] };
  const refused = { quantity: 4, refused: true };

  it("shows the item's count and a waiting tick", () => {
    expect(rowState(local, OUT, { out: waiting })).toEqual({ total: 4, ticked: 1, full: false, waiting: true, refused: false });
  });

  it("doesn't count 0 of 0 as done", () => {
    expect(rowState(item("a", 4), BACK).full).toBe(false);
  });

  it("shows a refused tick as not saved, not as waiting", () => {
    expect(rowState(local, OUT, { out: refused })).toMatchObject({ waiting: false, refused: true });
  });

  it("shows a tick only under its own direction", () => {
    expect(rowState(local, BACK, { out: waiting })).toMatchObject({ waiting: false, refused: false });
    expect(rowState(local, BACK, { out: refused })).toMatchObject({ waiting: false, refused: false });
  });
});

describe("mergeTick", () => {
  it("replaces the counts of one item and leaves the given sheet alone", () => {
    const sheet = { hasGearWindow: true, storages: [storage("s", item("a", 4), item("b", 2))] };
    const before = structuredClone(sheet);

    const next = mergeTick(sheet, "b", { quantity: 3, out: 3, back: 1 });

    expect(next).toEqual({ hasGearWindow: true, storages: [storage("s", item("a", 4), item("b", 3, 3, 1))] });
    expect(sheet).toEqual(before);
  });
});
