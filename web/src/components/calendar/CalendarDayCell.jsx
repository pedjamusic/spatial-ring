import { isToday, isInMonth } from "./calendarUtils";

const PILL_STYLES = {
  start: "bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300",
  single: "bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300",
  ongoing: "bg-blue-50 text-blue-500 dark:bg-blue-900/20 dark:text-blue-400",
  end: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
};

const PAST_PILL = "bg-gray-100 text-gray-400 dark:bg-neutral-700/30 dark:text-neutral-500";

const INDICATOR_COLORS = {
  start: "bg-teal-600",
  single: "bg-teal-600",
  ongoing: "bg-blue-300 dark:bg-blue-500",
  end: "bg-amber-500",
};

const PAST_INDICATOR = "bg-gray-300 dark:bg-neutral-600";

// Built once: the year view renders 504 cells, and creating a formatter is the slow part.
const DAY_LABEL = new Intl.DateTimeFormat(undefined, { month: "long", day: "numeric" });

/**
 * A single day cell used by both month and year views.
 * size="lg" → month view (Preline-style event pills)
 * size="sm" → year view (dots only)
 */
export default function CalendarDayCell({
  date,
  year,
  month,
  entries = [],
  size = "lg",
  onClick,
  labelField,
}) {
  const inMonth = isInMonth(date, year, month);
  const today = isToday(date);
  const hasEvents = entries.length > 0;

  const dayNum = date.getDate();

  // An empty day does nothing when pressed, so as a button it is a dead Tab stop.
  const Cell = hasEvents ? "button" : "div";
  const cellProps = hasEvents ? { type: "button", onClick } : {};

  // --- Year view (compact, dots only) ---
  if (size === "sm") {
    const active = entries.filter((e) => !e.isPast);
    const past = entries.filter((e) => e.isPast);

    const starts = active.filter(
      (e) => e.classification === "start" || e.classification === "single",
    );
    const ongoing = active.filter((e) => e.classification === "ongoing");
    const ends = active.filter((e) => e.classification === "end");

    // The dots say "has events" by colour only, so put it in the name. The month
    // is there because the year view shows each day number twelve times.
    const label = hasEvents
      ? `${DAY_LABEL.format(date)}, ${entries.length} ${entries.length === 1 ? "event" : "events"}`
      : undefined;

    return (
      <Cell
        {...cellProps}
        aria-label={label}
        className={[
          "flex size-6 flex-col items-center justify-center rounded text-xs",
          !inMonth && "text-gray-300 dark:text-neutral-600",
          inMonth && !today && "text-gray-700 hover:bg-gray-100 dark:text-neutral-300 dark:hover:bg-neutral-700",
          today && "font-bold text-blue-600",
          hasEvents && "cursor-pointer",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <span>{dayNum}</span>
        {hasEvents && (
          <div className="mt-0.5 flex gap-0.5">
            {starts.length > 0 && (
              <span
                className={`inline-block rounded-full bg-teal-600 ${starts.length > 1 ? "h-1 w-2" : "size-1"}`}
              />
            )}
            {ongoing.length > 0 && (
              <span
                className={`inline-block h-1 rounded-full bg-blue-300 dark:bg-blue-500 ${ongoing.length > 1 ? "w-2.5" : "w-1.5"}`}
              />
            )}
            {ends.length > 0 && (
              <span
                className={`inline-block rounded-full bg-amber-500 ${ends.length > 1 ? "h-1 w-2" : "size-1"}`}
              />
            )}
            {past.length > 0 && starts.length === 0 && ongoing.length === 0 && ends.length === 0 && (
              <span
                className={`inline-block rounded-full bg-gray-300 dark:bg-neutral-600 ${past.length > 1 ? "h-1 w-2" : "size-1"}`}
              />
            )}
          </div>
        )}
      </Cell>
    );
  }

  // --- Month view (Preline-style: event pills with name + time) ---
  return (
    <Cell
      {...cellProps}
      className={[
        "flex min-h-[6.5rem] flex-col border-t border-gray-200 px-1.5 pt-1.5 pb-1 text-left dark:border-neutral-700",
        !inMonth && "bg-gray-50/50 dark:bg-neutral-800/30",
        inMonth && "bg-white dark:bg-transparent",
        hasEvents && "cursor-pointer hover:bg-gray-50 dark:hover:bg-neutral-800/50",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* Day number */}
      <span
        className={[
          "mb-1 inline-flex size-7 items-center justify-center rounded-full text-base",
          !inMonth && "text-gray-400 dark:text-neutral-500",
          inMonth && !today && "text-gray-800 dark:text-neutral-200",
          today && "bg-blue-600 font-semibold text-white",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {dayNum}
      </span>

      {/* Event pills */}
      {hasEvents && (
        <div className="flex flex-1 flex-col gap-0.5 overflow-hidden">
          {entries.slice(0, 2).map((entry) => (
              <div
                key={`${entry.event.id}-${entry.classification}`}
                className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-xs leading-tight ${entry.isPast ? PAST_PILL : PILL_STYLES[entry.classification]}`}
              >
                <span
                  className={`inline-block size-1.5 shrink-0 rounded-full ${entry.isPast ? PAST_INDICATOR : INDICATOR_COLORS[entry.classification]}`}
                />
                <span className="truncate font-medium">
                  {entry.event[labelField]}
                </span>
              </div>
            ))}
          {entries.length > 2 && (
            <div
              className="flex items-center gap-1 rounded bg-gray-100 px-1.5 py-0.5 text-xs leading-tight text-gray-500 dark:bg-neutral-700/40 dark:text-neutral-400"
              aria-label={`${entries.length - 2} more events`}
            >
              <span className="flex gap-px">
                <span className="size-0.5 rounded-full bg-current" />
                <span className="size-0.5 rounded-full bg-current" />
                <span className="size-0.5 rounded-full bg-current" />
              </span>
              <span className="font-medium">+{entries.length - 2} more</span>
            </div>
          )}
        </div>
      )}
    </Cell>
  );
}
