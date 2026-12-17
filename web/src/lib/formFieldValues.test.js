import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  fromDateTimeLocalValue,
  normalizeInputValue,
  toDateTimeLocalValue,
} from "./formFieldValues";

describe("normalizeInputValue", () => {
  it("keeps zero for numeric input", () => {
    expect(normalizeInputValue("number", "0")).toBe(0);
  });

  it("returns empty string for cleared numeric input", () => {
    expect(normalizeInputValue("number", "")).toBe("");
  });

  it("parses numeric strings to numbers", () => {
    expect(normalizeInputValue("number", "42")).toBe(42);
  });

  it("returns raw value for non-number inputs", () => {
    expect(normalizeInputValue("text", "abc")).toBe("abc");
  });
});

// Pin the zone so the tests fail in a UTC CI too if the conversion is skipped.
describe("datetime-local conversion (Europe/Belgrade)", () => {
  let previousTz;

  beforeEach(() => {
    previousTz = globalThis.process.env.TZ;
    globalThis.process.env.TZ = "Europe/Belgrade";
  });

  afterEach(() => {
    if (previousTz === undefined) delete globalThis.process.env.TZ;
    else globalThis.process.env.TZ = previousTz;
  });

  it("uses the pinned zone", () => {
    expect(new Date("2026-12-19T14:30:00Z").getTimezoneOffset()).toBe(-60);
  });

  it("converts local winter time to UTC", () => {
    expect(fromDateTimeLocalValue("2026-12-19T14:30")).toBe("2026-12-19T13:30:00.000Z");
  });

  it("converts local summer time to UTC", () => {
    expect(fromDateTimeLocalValue("2026-07-01T14:30")).toBe("2026-07-01T12:30:00.000Z");
  });

  it("shows UTC winter time as local", () => {
    expect(toDateTimeLocalValue("2026-12-19T13:30:00.000Z")).toBe("2026-12-19T14:30");
  });

  it("shows UTC summer time as local", () => {
    expect(toDateTimeLocalValue("2026-07-01T12:30:00.000Z")).toBe("2026-07-01T14:30");
  });

  it("normalizeInputValue converts datetime-local input to UTC", () => {
    expect(normalizeInputValue("datetime-local", "2026-12-19T14:30")).toBe(
      "2026-12-19T13:30:00.000Z",
    );
  });

  it("keeps an unparseable date, so the API rejects it instead of clearing the field", () => {
    expect(fromDateTimeLocalValue("12026-12-17T14:30")).toBe("12026-12-17T14:30");
  });

  it("keeps the minutes while a year is half typed, in a zone whose old offset has seconds", () => {
    globalThis.process.env.TZ = "Europe/Berlin";
    expect(toDateTimeLocalValue(fromDateTimeLocalValue("0002-12-17T14:30"))).toBe("0002-12-17T14:30");
  });

  it("gives empty string for blank input", () => {
    expect(fromDateTimeLocalValue("")).toBe("");
    expect(toDateTimeLocalValue("")).toBe("");
    expect(normalizeInputValue("datetime-local", "")).toBe("");
  });
});
