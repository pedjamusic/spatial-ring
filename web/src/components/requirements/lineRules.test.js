import { describe, expect, it } from "vitest";
import { assetLabel, lineStatus, parseQuantity, quantityToSet, stillShort } from "./lineRules";

const line = (over = {}) => ({ quantity: 4, covered: 2, overbooked: false, ...over });

describe("lineStatus", () => {
  it("is red 'Nothing reserved' when nothing is covered, even without dates", () => {
    expect(lineStatus(line({ covered: 0 }), false)).toEqual({ label: "Nothing reserved", variant: "red" });
  });
  it("is red 'No dates' when covered but there is no gear window", () => {
    expect(lineStatus(line(), false)).toEqual({ label: "No dates", variant: "red" });
  });
  it("is red 'Overbooked' before the coverage checks", () => {
    expect(lineStatus(line({ overbooked: true, covered: 4 }), true)).toEqual({ label: "Overbooked", variant: "red" });
  });
  it("is yellow when partly covered", () => {
    expect(lineStatus(line(), true)).toEqual({ label: "Partly covered", variant: "yellow" });
  });
  it("is green when fully covered", () => {
    expect(lineStatus(line({ covered: 4 }), true)).toEqual({ label: "Covered", variant: "green" });
  });
});

describe("stillShort", () => {
  it("is the gap to the quantity", () => {
    expect(stillShort(line())).toBe(2);
  });
  it("never goes below zero", () => {
    expect(stillShort(line({ covered: 6 }))).toBe(0);
  });
});

describe("quantityToSet", () => {
  it("adds what the line already holds to what is still short", () => {
    expect(quantityToSet(line(), { reserved: 2, free: 5 })).toBe(4);
  });
  it("is capped by free stock", () => {
    expect(quantityToSet(line({ covered: 0 }), { reserved: 0, free: 3 })).toBe(3);
  });
  it("keeps the existing count when nothing is free", () => {
    expect(quantityToSet(line(), { reserved: 2, free: 0 })).toBe(2);
  });
});

describe("assetLabel", () => {
  it("appends make and model when present", () => {
    expect(assetLabel({ name: "SM58", make: "Shure", model: "58" })).toBe("SM58 (Shure 58)");
  });
  it("is the bare name otherwise", () => {
    expect(assetLabel({ name: "SM58", make: null, model: null })).toBe("SM58");
  });
});

describe("parseQuantity", () => {
  it("accepts a whole number from the minimum up", () => {
    expect(parseQuantity("6", 6)).toBe(6);
  });
  it("rejects below the minimum, fractions and empty text", () => {
    expect(parseQuantity("5", 6)).toBeNull();
    expect(parseQuantity("1.5")).toBeNull();
    expect(parseQuantity("")).toBeNull();
  });
});
