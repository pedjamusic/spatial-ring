import { tickCount } from "./tickRules";

const total = (events, field) => events.reduce((sum, event) => sum + event[field], 0);

// The second line of UnsentNotice.jsx. `events` is what getUnsent() answers.
export function noticeText(events, loginNeeded) {
  if (events.length === 0) return "Nothing left to send";
  const waiting = total(events, "waiting");
  const refused = total(events, "refused");
  if (!waiting) return `${tickCount(refused)} not saved`;
  // Short enough for one line on a phone, so the notice keeps its height when the ticks are sent.
  const toSend = loginNeeded ? `Log in to send ${tickCount(waiting)}` : `${tickCount(waiting)} to send`;
  return refused ? `${toSend} · ${refused} not saved` : toSend;
}
