import { describe, expect, it } from "vitest";
import { isFieldHidden } from "./fieldMapping";

const field = { name: "performedBy", kind: "object", isList: false };

describe("isFieldHidden", () => {
  it("hides a field flagged hideInForm", () => {
    expect(isFieldHidden(field, { performedBy: { hideInForm: true } })).toBe(true);
  });

  it("shows the same field without the flag", () => {
    expect(isFieldHidden(field, { performedBy: { hideInTable: true } })).toBe(false);
  });
});
