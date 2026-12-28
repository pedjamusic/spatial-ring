import { describe, expect, it } from "vitest";
import { matchesTyped } from "./matchesTyped";

describe("matchesTyped", () => {
  it.each(["sm58", "sm-58", "sm 58"])("finds both SM58 spellings, not the SM57, for %j", (typed) => {
    expect(matchesTyped("Vocal mic (Shure SM58)", typed)).toBe(true);
    expect(matchesTyped("Vocal mic (Shure SM-58)", typed)).toBe(true);
    expect(matchesTyped("Instrument mic (Shure SM57)", typed)).toBe(false);
  });

  it.each([
    ["3-pin DMX", "3pin", true],
    ["5-pin DMX", "3pin", false],
    ["Moving Head Spot (Robe Pointe)", "mh", true],
    ["Digital mixer (Yamaha QL1)", "mh", false],
    ["Mic stand (K&M 210/9)", "km210", true],
    ["Vocal mic (Shure SM58)", "shure 58", true],
    ["Vocal mic (Shure SM58)", "58 SHURE", true],
    ["Instrument mic (Shure SM57)", "shure 58", false],
    ["Bušilica", "busilica", true],
    ["Busilica", "Bušilica", true],
    ["Đačka lampa", "dacka", true],
    ["Dacka lampa", "đačka", true],
    ["Vocal mic (Shure SM58)", "", true],
    ["Vocal mic (Shure SM58)", "   ", true],
    ["Vocal mic (Shure SM58)", "-", true],
  ])("label %j, typed %j -> %j", (text, typed, expected) => {
    expect(matchesTyped(text, typed)).toBe(expected);
  });
});
