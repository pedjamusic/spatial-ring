import { useRef, useState } from "react";
import { Button, Checkbox, Group, Input, NumberField, Tab, TabList, TabPanel, Tabs } from "react-aria-components";
import { Link, useLocation } from "react-router-dom";
import { formatDateTime } from "../../lib/formatDateTime";
import { inputClasses } from "../../lib/formStyles";
import { toast } from "../../lib/toast";
import { addTick, sync } from "./checklistQueue";
import {
  DIRECTION,
  checklistStorages,
  counterRange,
  neverOutCount,
  openingDirection,
  rowState,
  tickQuantity,
} from "./checklistRules";
import { assetLabel } from "./lineRules";
import { card, emptyNote, focusRing, primaryButton, secondaryButton, sectionHeading } from "./styles";
import { localItem, waitingCount } from "./tickRules";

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

// 44 px, the smallest comfortable touch target.
const TOUCH_SIZE = "size-11 shrink-0";
const STEP_BUTTON = `${secondaryButton} ${TOUCH_SIZE} text-lg`;
const WHOLE_NUMBERS = { maximumFractionDigits: 0 };

function Counter({ item, direction, edit, onEdit, onSave }) {
  const { min, max, start } = counterRange(item, direction);
  const stored = item[direction];
  // An edit only holds for the stored count it was made on. When that changes, by a tap on the row or
  // from another phone, the counter starts over, or Save would overwrite the new count unseen.
  const count = edit?.stored === stored ? edit.count : start;
  // False for an empty field (NaN) too.
  const valid = count >= min && count <= max;

  function submit(event) {
    event.preventDefault();
    if (valid) onSave(count);
    else toast.error(`Enter a number from ${min} to ${max}`);
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2 pb-3 text-sm text-gray-900 dark:text-neutral-100">
      <NumberField
        aria-label={direction === DIRECTION.OUT ? "How many out" : "How many back"}
        value={count}
        onChange={(next) => onEdit({ stored, count: next })}
        minValue={min}
        maxValue={max}
        formatOptions={WHOLE_NUMBERS}
        // The default turns a mistyped 33 into the maximum, and the same tap on Save would send that.
        commitBehavior="validate"
        validationBehavior="aria"
        isInvalid={!valid}
      >
        <Group className="flex items-center gap-1">
          <Button slot="decrement" className={STEP_BUTTON}>−</Button>
          {/* 16 px at every width: iOS zooms into anything smaller. */}
          <Input className={`${inputClasses(!valid)} h-11 w-16! text-center tabular-nums sm:text-base!`} />
          <Button slot="increment" className={STEP_BUTTON}>+</Button>
        </Group>
      </NumberField>
      <span>of {max}</span>
      <Button type="submit" className={`${primaryButton} ml-auto min-h-11`}>
        Save
      </Button>
    </form>
  );
}

function Row({ item, direction, state, stalled, onTick }) {
  const { total, ticked, full, waiting, refused } = state;
  const [open, setOpen] = useState(false);
  // { stored, count } from the counter.
  const [edit, setEdit] = useState(null);
  const toggle = useRef(null);
  const adjustable = total > 1;
  const marked = ticked > 0;
  const partly = marked && !full;

  function toggleCounter() {
    // Opens at the row's count, so Save after another phone's change accepts it.
    if (!open) setEdit(null);
    setOpen(!open);
  }

  function save(quantity) {
    // Close now, not when the answer arrives: the rows below move up, and by then the crew is tapping them.
    toggle.current.focus();
    setOpen(false);
    onTick(quantity);
  }

  return (
    <div>
      <div className="flex items-center gap-3">
        <Checkbox
          isSelected={full}
          isIndeterminate={partly}
          onChange={() => onTick(tickQuantity(item, direction))}
          className="flex min-h-13 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 text-sm text-gray-900 data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-blue-600 dark:text-neutral-100"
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
            {waiting && <span className="block text-xs">{stalled ? "Waiting" : "Saving…"}</span>}
            {refused && <span className="block text-xs font-medium text-red-700 dark:text-red-400">Not saved</span>}
          </span>
        </Checkbox>
        {adjustable ? (
          <Button
            ref={toggle}
            aria-label={`Set how many of ${assetLabel(item)}`}
            aria-expanded={open}
            onPress={toggleCounter}
            className={STEP_BUTTON}
          >
            ±
          </Button>
        ) : (
          // Keeps the quantities in one column.
          <span aria-hidden="true" className={TOUCH_SIZE} />
        )}
      </div>
      {adjustable && open && (
        <Counter item={item} direction={direction} edit={edit} onEdit={setEdit} onSave={save} />
      )}
    </div>
  );
}

export default function Checklist({ eventId, checklist, stalled, outdated, loginNeeded }) {
  const { sheet, ticks } = checklist;
  // The sheet as this phone sees it, waiting ticks included.
  const localStorages = sheet.storages.map((storage) => ({
    ...storage,
    items: storage.items.map((item) => localItem(item, ticks[item.id])),
  }));
  // Set once: ticking the last row must not move the crew to the other tab.
  const [direction, setDirection] = useState(() => openingDirection(localStorages));
  const loadOutTab = useRef(null);
  const location = useLocation();

  function tick(item, quantity) {
    // Without signal the server can't say it.
    if (quantity < counterRange(item, direction).min) {
      toast.error(`${item.back} already back, so no fewer can be out`);
      return;
    }
    addTick(eventId, item.id, direction, quantity);
  }

  function switchTo(next) {
    setDirection(next);
    sync(eventId, { reload: true });
  }

  // The button that calls this goes away with its tab, so focus has to move.
  function goToLoadOut() {
    switchTo(DIRECTION.OUT);
    loadOutTab.current.focus();
  }

  const toSend = waitingCount(ticks);
  // The wrapper is always there, so a screen reader announces what comes into it. Last and sticky: no row moves.
  // It has its own background because the card is see-through in dark mode, and rows scroll behind it.
  const loginBar = (
    <div role="status" className="sticky bottom-2 rounded-xl bg-white dark:bg-neutral-900">
      {loginNeeded && (
        <div className={`${card} flex flex-wrap items-center justify-between gap-3 text-sm text-gray-900 max-sm:p-3 dark:text-neutral-100`}>
          <span>
            {toSend ? `Log in to send ${toSend} ${toSend === 1 ? "tick" : "ticks"}` : "Log in to update the list"}
          </span>
          <Link to="/login" state={{ from: location }} className={`${primaryButton} min-h-11`}>
            Log in
          </Link>
        </div>
      )}
    </div>
  );

  if (sheet.storages.length === 0) {
    return (
      <>
        <p className={emptyNote}>Nothing to tick yet. Reserve gear on the event page.</p>
        {loginBar}
      </>
    );
  }

  const storages = checklistStorages(localStorages, direction, ticks).map((storage) => ({
    ...storage,
    rows: storage.items.map((item) => ({ item, state: rowState(item, direction, ticks[item.id]) })),
  }));
  const rows = storages.flatMap((storage) => storage.rows);
  const done = rows.filter(({ state }) => state.full).length;
  // Both tabs: it is what this phone still has to send.
  const waiting = stalled ? toSend : 0;
  const refused = rows.filter(({ state }) => state.refused).length;
  // The other tab's too: once its toast is gone, nothing else on this one shows it.
  const otherTab = TABS.find(({ id }) => id !== direction);
  const refusedThere = Object.values(ticks).filter((itemTicks) => itemTicks[otherTab.id]?.refused).length;
  const neverOut = neverOutCount(localStorages);
  const listLine = [
    rows.length > 0 && `${done} of ${rows.length} ticked`,
    outdated && `list from ${formatDateTime(checklist.savedAt)}`,
  ];
  const unsavedLine = [
    waiting && `${waiting} waiting to send`,
    refused && `${refused} not saved`,
    refusedThere && `${refusedThere} not saved on ${otherTab.label}`,
  ];

  return (
    <Tabs selectedKey={direction} onSelectionChange={switchTo} className="space-y-4">
      <TabList aria-label="Direction" className="shadow-2xs flex rounded-xl sm:inline-flex">
        {TABS.map(({ id, label }) => (
          <Tab key={id} id={id} ref={id === DIRECTION.OUT ? loadOutTab : undefined} className={TAB}>
            {label}
          </Tab>
        ))}
      </TabList>

      {/* Room for both lines, or the rows would move under the next tap when the second one appears. */}
      <p role="status" className="min-h-10 text-sm text-gray-600 dark:text-neutral-300">
        <span className="block">{listLine.filter(Boolean).join(" · ")}</span>
        <span className="block">{unsavedLine.filter(Boolean).join(" · ")}</span>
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
            {/* A focused row behind the sticky login bar counts as visible, so it isn't scrolled. The margin covers the
                bar (70px + 8px) and the part of a row below its checkbox. */}
            <ul className="divide-y divide-gray-200 dark:divide-neutral-700 [&_button]:scroll-mb-32 [&_input]:scroll-mb-32">
              {storage.rows.map(({ item, state }) => (
                <li key={item.id}>
                  <Row
                    item={item}
                    direction={direction}
                    state={state}
                    stalled={stalled}
                    onTick={(quantity) => tick(item, quantity)}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </TabPanel>
      {loginBar}
    </Tabs>
  );
}
