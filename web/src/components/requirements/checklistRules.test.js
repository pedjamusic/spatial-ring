import { describe, expect, it } from "vitest";
import {
  DIRECTION,
  checklistStorages,
  mergeReload,
  mergeTick,
  neverOutCount,
  openingDirection,
  rowState,
  settleTicks,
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
    expect(ids(checklistStorages(storages, OUT))).toEqual([["z", ["c", "b", "a"]], ["empty", ["d"]], ["y", ["e"]]]);
  });

  it("lists only what went out on load-in and drops storages left empty", () => {
    expect(ids(checklistStorages(storages, BACK))).toEqual([["z", ["b", "a"]], ["y", ["e"]]]);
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
  const stored = item("a", 4, 1);
  const tick = (status) => ({ direction: OUT, quantity: 4, status });

  it("shows the wanted count while saving", () => {
    expect(rowState(stored, OUT, tick("saving"))).toEqual({ total: 4, ticked: 4, saving: true, failed: false });
  });

  it("shows the stored count and the failure after a tick failed", () => {
    expect(rowState(stored, OUT, tick("failed"))).toEqual({ total: 4, ticked: 1, saving: false, failed: true });
  });

  it("shows a failure only under its own direction", () => {
    expect(rowState(stored, BACK, tick("failed")).failed).toBe(false);
  });

  it("stays locked under the other direction while saving, showing the stored count", () => {
    expect(rowState(stored, BACK, tick("saving"))).toMatchObject({ ticked: 0, saving: true });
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

describe("mergeReload", () => {
  it("takes the reloaded counts, except for ticks answered while it was loading", () => {
    const current = { storages: [storage("s", item("a", 4, 4), item("b", 2))] };
    const reloaded = { storages: [storage("s", item("a", 4), item("b", 2, 2), item("c", 1))] };

    expect(mergeReload(current, reloaded, new Set(["a"]))).toEqual({
      storages: [storage("s", item("a", 4, 4), item("b", 2, 2), item("c", 1))],
    });
  });
});

describe("settleTicks", () => {
  it("drops only the failed ticks whose wanted count is stored", () => {
    const sheet = { storages: [storage("s", item("a", 4, 4), item("b", 4, 1), item("c", 4, 4))] };
    const tick = (status) => ({ direction: OUT, quantity: 4, status });

    expect(settleTicks({ a: tick("failed"), b: tick("failed"), c: tick("saving") }, sheet)).toEqual({
      b: tick("failed"),
      c: tick("saving"),
    });
  });
});
