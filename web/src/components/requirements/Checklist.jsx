import { useCallback, useEffect, useRef, useState } from "react";
import { Checkbox, Tab, TabList, TabPanel, Tabs } from "react-aria-components";
import { REQUEST_TIMEOUT_MS, isConnectionError } from "../../lib/connection";
import { toast } from "../../lib/toast";
import {
  DIRECTION,
  checklistStorages,
  mergeReload,
  mergeTick,
  neverOutCount,
  openingDirection,
  rowState,
  settleTicks,
  tickBody,
} from "./checklistRules";
import { assetLabel } from "./lineRules";
import { requirementsApi } from "./requirementsApi";
import { card, emptyNote, focusRing, secondaryButton, sectionHeading } from "./styles";

const TABS = [
  { id: DIRECTION.OUT, label: "Load-out" },
  { id: DIRECTION.BACK, label: "Load-in" },
];

const TAB = `flex min-h-12 flex-1 cursor-pointer items-center justify-center border px-6 text-sm font-medium sm:flex-none ${focusRing} first:rounded-l-md last:-ml-px last:rounded-r-md border-gray-300 bg-white text-gray-700 hover:bg-gray-50 data-[selected]:shadow-glow data-[selected]:border-blue-600 data-[selected]:bg-blue-600 data-[selected]:text-white data-[selected]:shadow-blue-600/50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700 dark:data-[selected]:border-blue-600 dark:data-[selected]:bg-blue-600 dark:data-[selected]:text-white`;

const BOX = "flex size-6 shrink-0 items-center justify-center rounded border text-white";
const BOX_EMPTY = "border-gray-400 bg-white dark:border-neutral-500 dark:bg-neutral-800";
const BOX_MARKED = "border-blue-600 bg-blue-600";

const CHECK_PATH = "M3 8l3 3 5-7";
const DASH_PATH = "M3 7h8";

function Row({ item, state, onTick }) {
  const { total, ticked, saving, failed } = state;
  const full = ticked >= total;
  const marked = ticked > 0;
  const partly = marked && !full;

  return (
    <Checkbox
      isSelected={full}
      isIndeterminate={partly}
      // Read-only, not disabled: a disabled control drops keyboard focus.
      isReadOnly={saving}
      onChange={onTick}
      className={`flex min-h-13 w-full cursor-pointer items-center gap-3 py-2 text-sm text-gray-900 data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-blue-600 data-[readonly]:cursor-default dark:text-neutral-100 ${saving ? "opacity-60" : ""}`}
    >
      <span aria-hidden="true" className={`${BOX} ${marked ? BOX_MARKED : BOX_EMPTY}`}>
        {marked && (
          <svg className="size-4" viewBox="0 0 14 14" fill="none">
            <path d={full ? CHECK_PATH : DASH_PATH} stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
      <span className="min-w-0 flex-1 break-words">
        <span className="block font-medium">{assetLabel(item)}</span>
        {item.shelf && <span className="block text-xs text-gray-500 dark:text-neutral-400">{item.shelf}</span>}
      </span>
      {/* The row's minimum height and this width leave room for the status: if it grew the row,
          the rows below would move away from under the next tap. */}
      <span className="min-w-16 shrink-0 text-right">
        <span className="block tabular-nums">{partly ? `${ticked} of ${total}` : `× ${total}`}</span>
        {saving && <span className="block text-xs">Saving…</span>}
        {failed && <span className="block text-xs font-medium text-red-700 dark:text-red-400">Not saved</span>}
      </span>
    </Checkbox>
  );
}

export default function Checklist({ eventId, initialSheet }) {
  const [sheet, setSheet] = useState(initialSheet);
  // Set once: ticking the last row must not move the crew to the other tab.
  const [direction, setDirection] = useState(() => openingDirection(initialSheet.storages));
  // { [assetId]: { direction, quantity, status: "saving" | "failed" } }
  const [ticks, setTicks] = useState({});
  // The running reload, and the items whose tick was answered since it began.
  const reloading = useRef(null);
  const answered = useRef(new Set());
  const loadOutTab = useRef(null);

  const reload = useCallback(async () => {
    // The newest reload wins, so ten failed ticks don't download the sheet ten times at once.
    reloading.current?.abort();
    const controller = new AbortController();
    reloading.current = controller;
    setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const answeredIds = new Set();
    answered.current = answeredIds;
    try {
      const reloaded = await requirementsApi.pullSheet(eventId, { signal: controller.signal });
      setSheet((current) => mergeReload(current, reloaded, answeredIds));
      setTicks((current) => settleTicks(current, reloaded));
    } catch {
      // Quiet: the sheet on screen stays, and the next tick reports its own failure.
    }
  }, [eventId]);

  // Another phone may have ticked while this one was in a pocket.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") reload();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [reload]);

  async function tick(item) {
    const body = tickBody(item, direction);
    const entry = { direction, quantity: body.quantity, status: "saving" };
    setTicks((current) => ({ ...current, [item.id]: entry }));
    try {
      const totals = await requirementsApi.tick(eventId, item.id, body, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      answered.current.add(item.id);
      setSheet((current) => mergeTick(current, item.id, totals));
      setTicks((current) => {
        const rest = { ...current };
        delete rest[item.id];
        return rest;
      });
    } catch (err) {
      setTicks((current) => ({ ...current, [item.id]: { ...entry, status: "failed" } }));
      // A lost connection shows on the row only: many failed ticks must not stack pop-ups over the list.
      if (!isConnectionError(err)) toast.error(err.message);
      reload();
    }
  }

  function switchTo(next) {
    setDirection(next);
    reload();
  }

  // The button that calls this goes away with its tab, so focus has to move.
  function goToLoadOut() {
    switchTo(DIRECTION.OUT);
    loadOutTab.current.focus();
  }

  if (sheet.storages.length === 0) {
    return <p className={emptyNote}>Nothing to tick yet. Reserve gear on the event page.</p>;
  }

  const storages = checklistStorages(sheet.storages, direction).map((storage) => ({
    ...storage,
    rows: storage.items.map((item) => ({ item, state: rowState(item, direction, ticks[item.id]) })),
  }));
  const rows = storages.flatMap((storage) => storage.rows);
  // Counts what the server has, not what is still being saved.
  const done = rows.filter(({ item, state }) => item[direction] >= state.total).length;
  const failed = rows.filter(({ state }) => state.failed).length;
  const neverOut = neverOutCount(sheet.storages);

  return (
    <Tabs selectedKey={direction} onSelectionChange={switchTo} className="space-y-4">
      <TabList aria-label="Direction" className="shadow-2xs flex rounded-xl sm:inline-flex">
        {TABS.map(({ id, label }) => (
          <Tab key={id} id={id} ref={id === DIRECTION.OUT ? loadOutTab : undefined} className={TAB}>
            {label}
          </Tab>
        ))}
      </TabList>

      <p role="status" className="text-sm text-gray-600 dark:text-neutral-300">
        {rows.length > 0 && `${done} of ${rows.length} ticked${failed ? ` · ${failed} not saved` : ""}`}
      </p>

      <TabPanel key={direction} id={direction} className={`space-y-4 ${focusRing}`}>
        {direction === DIRECTION.BACK && neverOut > 0 && (
          <div className={`${emptyNote} flex flex-wrap items-center gap-3`}>
            <span>
              {neverOut === 1 ? "1 item was" : `${neverOut} items were`} never ticked out.
            </span>
            <button type="button" onClick={goToLoadOut} className={secondaryButton}>
              Go to Load-out
            </button>
          </div>
        )}
        {storages.map((storage) => (
          <section key={storage.id ?? "unknown"} className={`${card} max-sm:p-3`}>
            <h2 className={`mb-1 break-words ${sectionHeading}`}>{storage.name ?? "Unknown location"}</h2>
            <ul className="divide-y divide-gray-200 dark:divide-neutral-700">
              {storage.rows.map(({ item, state }) => (
                <li key={item.id}>
                  <Row item={item} state={state} onTick={() => tick(item)} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </TabPanel>
    </Tabs>
  );
}
