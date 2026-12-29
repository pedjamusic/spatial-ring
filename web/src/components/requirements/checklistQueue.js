// Keeps each event's checklist on the phone and sends its ticks when the server can be reached.
import { getToken } from "../../lib/auth";
import { REQUEST_TIMEOUT_MS } from "../../lib/connection";
import { toast } from "../../lib/toast";
import { allItems } from "./checklistRules";
import { assetLabel } from "./lineRules";
import { requirementsApi } from "./requirementsApi";
import {
  applySheet,
  markSent,
  nextTick,
  recordTick,
  settleRefusal,
  settleSent,
  unmarkSent,
  waitingCount,
} from "./tickRules";

// The 1 is the format version of the stored record.
const KEY_PREFIX = "checklist:1:";
const RETRY_MS = 30_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_MS = 30 * DAY_MS;

// Answers that turn down this very tick. Sending it again as it is won't help.
const REFUSALS = new Set([400, 404, 409]);
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_SERVER_ERROR = 500;

const STORAGE_FULL = "This phone's storage is full. Ticks are kept only while this page is open.";

const listeners = new Set();
// eventId -> { raw, record }: the same string gives the same object, as useSyncExternalStore needs.
const parsed = new Map();
// Records that didn't fit in storage.
const unsaved = new Map();
const stalled = new Set();
// Events whose saved list may be old: a reload was wanted and didn't happen.
const outdated = new Set();
// eventId -> { reload, skipped, refusals, items, notSaved, done }
const runs = new Map();
let warnedFull = false;
// The token the server turned down. An expired one never works again, so any other token means a new login.
// Not null to begin with: that is what getToken() answers once the token is gone.
let refusedToken;

const keyOf = (eventId) => `${KEY_PREFIX}${eventId}`;
// With a saved list on screen an expired login mustn't take the page away. Without one, the login page is right.
const requestOptions = (eventId) => ({
  signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  keepPageOn401: Boolean(getChecklist(eventId)),
});
const emit = () => listeners.forEach((listener) => listener());
const waitingIn = (eventId) => waitingCount(getChecklist(eventId)?.ticks ?? {});

export function subscribe(listener) {
  listeners.add(listener);
  // Another tab writing to storage.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function getChecklist(eventId) {
  if (unsaved.has(eventId)) return unsaved.get(eventId);
  const raw = localStorage.getItem(keyOf(eventId));
  if (parsed.get(eventId)?.raw !== raw) parsed.set(eventId, { raw, record: JSON.parse(raw) });
  return parsed.get(eventId).record;
}

export function isStalled(eventId) {
  return stalled.has(eventId);
}

export function isOutdated(eventId) {
  return outdated.has(eventId);
}

export function isLoginNeeded() {
  return refusedToken === getToken();
}

export function markOutdated(eventId) {
  outdated.add(eventId);
  emit();
}

function save(eventId, record) {
  try {
    const raw = JSON.stringify(record);
    localStorage.setItem(keyOf(eventId), raw);
    parsed.set(eventId, { raw, record });
    unsaved.delete(eventId);
  } catch {
    unsaved.set(eventId, record);
    if (!warnedFull) toast.error(STORAGE_FULL);
    warnedFull = true;
  }
  emit();
}

function dropEvent(eventId) {
  const waiting = waitingIn(eventId);
  localStorage.removeItem(keyOf(eventId));
  unsaved.delete(eventId);
  emit();
  const lost = waiting ? `. ${waiting} ${waiting === 1 ? "tick was" : "ticks were"} not saved` : "";
  toast.error(`This event no longer exists${lost}`);
}

// So old events don't fill the storage. One with ticks is never removed.
function removeOldRecords(eventId) {
  const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
  for (const key of keys) {
    if (!key.startsWith(KEY_PREFIX) || key === keyOf(eventId)) continue;
    const { savedAt, ticks } = JSON.parse(localStorage.getItem(key));
    if (Object.keys(ticks).length === 0 && Date.now() - savedAt > KEEP_MS) localStorage.removeItem(key);
  }
}

// Answers whether a fresh sheet was saved.
async function load(eventId) {
  // Read before the requests go out: a login made while they are under way isn't the one refused.
  const token = getToken();
  try {
    const [event, sheet] = await Promise.all([
      requirementsApi.event(eventId, requestOptions(eventId)),
      requirementsApi.pullSheet(eventId, requestOptions(eventId)),
    ]);
    outdated.delete(eventId);
    save(eventId, applySheet(getChecklist(eventId), { name: event.name, sheet, savedAt: Date.now() }));
  } catch (err) {
    if (err.status === HTTP_UNAUTHORIZED) refusedToken = token;
    // Otherwise quiet: the saved sheet stays in use.
    if (err.status === HTTP_NOT_FOUND) dropEvent(eventId);
    return false;
  }
  removeOldRecords(eventId);
  return true;
}

// These answer whether the run can go on.
async function reload(eventId, run) {
  // One asked for while this one loads still runs.
  run.reload = false;
  if (await load(eventId)) return true;
  // Still wanted: the end of the run marks the list as old.
  run.reload = true;
  return false;
}

// One fresh sheet settles all the refused ticks of a run.
async function settleRefusals(eventId, run) {
  if (!(await reload(eventId, run))) return false;
  for (const { tick, message } of run.refusals) {
    const { assetId, direction } = tick;
    const { record, notSaved } = settleRefusal(getChecklist(eventId), assetId, direction);
    save(eventId, record);
    // One recognised as our own earlier count is sent again.
    run.skipped.delete(assetId);
    if (!notSaved) continue;
    const item = run.items.get(assetId);
    // Unknown only if it left the sheet before this run started.
    run.notSaved.push({ name: item ? assetLabel(item) : "Removed item", message });
  }
  run.refusals = [];
  return true;
}

async function send(eventId, tick, run) {
  const { assetId, direction, quantity, seen } = tick;
  const before = getChecklist(eventId);
  const marked = markSent(before, assetId, direction, quantity);
  save(eventId, marked);
  const token = getToken();
  try {
    const body = { direction, quantity, seen };
    const totals = await requirementsApi.tick(eventId, assetId, body, requestOptions(eventId));
    stalled.delete(eventId);
    save(eventId, settleSent(getChecklist(eventId), assetId, direction, quantity, totals));
    return true;
  } catch (err) {
    if (err.status === HTTP_UNAUTHORIZED) {
      // Turned away unprocessed. A count noted by an earlier request without an answer stays.
      if (marked !== before) save(eventId, unmarkSent(getChecklist(eventId), assetId, direction, quantity));
      refusedToken = token;
    }
    if (REFUSALS.has(err.status)) {
      // Settled together once the others are sent.
      run.refusals.push({ tick, message: err.message });
      run.skipped.add(assetId);
      return true;
    }
    // No answer, or the login ran out: the others would fail the same way.
    if (!(err.status >= HTTP_SERVER_ERROR)) return false;
    // One bad tick must not hold up the rest.
    run.skipped.add(assetId);
    return true;
  }
}

function reportNotSaved(notSaved) {
  if (notSaved.length === 0) return;
  const [first] = notSaved;
  toast.error(
    notSaved.length === 1
      ? `${first.name}: ${first.message}`
      : `Not saved: ${notSaved.map(({ name }) => name).join(", ")}`,
  );
}

async function runQueue(eventId, run) {
  for (;;) {
    const record = getChecklist(eventId);
    // Until the next login every request would be turned down. Without a saved list the api opens the login page.
    if (record && isLoginNeeded()) break;
    // Kept for the whole run: a refused item may be gone from the fresh sheet.
    if (record) allItems(record.sheet.storages).forEach((item) => run.items.set(item.id, item));
    const tick = record && nextTick(record.ticks, run.skipped);
    if (tick) {
      if (!(await send(eventId, tick, run))) break;
    } else if (run.refusals.length > 0) {
      if (!(await settleRefusals(eventId, run))) break;
    } else if (run.reload) {
      if (!(await reload(eventId, run))) break;
    } else break;
  }
  runs.delete(eventId);
  if (waitingIn(eventId) > 0) stalled.add(eventId);
  else stalled.delete(eventId);
  if (run.reload && getChecklist(eventId)) outdated.add(eventId);
  emit();
  reportNotSaved(run.notSaved);
}

export function sync(eventId, { reload = false } = {}) {
  const running = runs.get(eventId);
  if (running) {
    running.reload ||= reload;
    return running.done;
  }
  const run = { reload, skipped: new Set(), refusals: [], items: new Map(), notSaved: [] };
  runs.set(eventId, run);
  run.done = runQueue(eventId, run);
  return run.done;
}

export function addTick(eventId, assetId, direction, quantity) {
  save(eventId, recordTick(getChecklist(eventId), assetId, direction, quantity));
  sync(eventId);
}

export function watch(eventId) {
  // Only the tab on screen sends, so that two tabs don't send at once.
  const syncIfVisible = (options) => {
    if (document.visibilityState === "visible") sync(eventId, options);
  };
  // Another phone may have ticked while this one was in a pocket.
  const onVisibilityChange = () => syncIfVisible({ reload: true });
  // An old list is loaded again too, or its notice would stay after the signal is back.
  const retry = () => syncIfVisible({ reload: isOutdated(eventId) });
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("online", retry);
  const timer = setInterval(retry, RETRY_MS);
  return () => {
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("online", retry);
    clearInterval(timer);
  };
}
