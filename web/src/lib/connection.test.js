import { describe, expect, it } from "vitest";
import { isConnectionError } from "./connection";

describe("isConnectionError", () => {
  it("is true when no answer arrived", () => {
    expect(isConnectionError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isConnectionError(new DOMException("slow", "TimeoutError"))).toBe(true);
    expect(isConnectionError(new DOMException("stopped", "AbortError"))).toBe(true);
  });

  it("is false for an answer from the server", () => {
    expect(isConnectionError(new Error("Someone else changed this count"))).toBe(false);
  });
});
