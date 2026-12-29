import { describe, expect, it } from "vitest";
import { noticeText } from "./noticeText";

const event = (waiting, refused) => ({ waiting, refused });

describe("noticeText", () => {
  it.each([
    [[event(5, 0)], false, "5 ticks to send"],
    [[event(1, 0)], false, "1 tick to send"],
    [[event(3, 1), event(2, 0)], false, "5 ticks to send · 1 not saved"],
    [[event(0, 1)], true, "1 tick not saved"],
    [[event(5, 0)], true, "Log in to send 5 ticks"],
    [[event(5, 1)], true, "Log in to send 5 ticks · 1 not saved"],
    [[], true, "Nothing left to send"],
  ])("says %j, login needed %s: %s", (events, loginNeeded, text) => {
    expect(noticeText(events, loginNeeded)).toBe(text);
  });
});
