import { useId } from "react";
import { assetLabel, lineTargetName } from "./lineRules";
import { sectionHeading, sheetCard } from "./styles";

// On paper the invisible ::after makes the heading as tall as itself plus the column titles and a first row, and
// that block can't be split, so a heading never ends a page alone. Safari ignores break-after: avoid.
const KEEP_WITH_FIRST_ROW = "break-inside-avoid print:after:-mb-28 print:after:block print:after:h-28";
const HEADING = `mb-4 ${sectionHeading} ${KEEP_WITH_FIRST_ROW}`;
const NOTICE = "rounded-xl border px-4 py-3 text-sm";
const CELL = "break-words px-2 py-2 align-top first:pl-0 last:pr-0";
// Fixed widths, so the columns line up from one storage to the next. Item takes what is left.
const COLUMNS = [
  { label: "Out", width: "w-11" },
  { label: "Qty", width: "w-14" },
  { label: "Item", width: "" },
  { label: "Shelf", width: "w-20" },
  { label: "Department", width: "w-36" },
  { label: "Back", width: "w-14" },
];
const BLANK = "-";

// An empty square for the crew to tick on paper. There is nothing in it for a screen reader.
function TickBox() {
  return <span aria-hidden="true" className="inline-block size-4 rounded-sm border border-gray-400 dark:border-neutral-500" />;
}

function StorageTable({ storage }) {
  const headingId = useId();
  return (
    <section className={sheetCard}>
      <h2 id={headingId} className={`${HEADING} break-words`}>
        {storage.name ?? "Unknown location"}
      </h2>
      {/* A wide table scrolls here, so the page itself never scrolls sideways on a phone.
          On paper it must not: a scroll box can't be split across printed pages. */}
      <div className="overflow-x-auto print:overflow-visible">
        <table aria-labelledby={headingId} className="w-full min-w-lg table-fixed text-left text-sm text-gray-900 dark:text-neutral-100">
          <thead>
            <tr className="text-xs uppercase tracking-wide text-gray-500 dark:text-neutral-400">
              {COLUMNS.map(({ label, width }) => (
                <th key={label} scope="col" className={`${CELL} ${width} font-medium`}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {storage.items.map((item) => (
              <tr key={item.id} className="break-inside-avoid border-t border-gray-200 dark:border-neutral-700">
                <td className={CELL}>
                  <TickBox />
                </td>
                <td className={`${CELL} tabular-nums`}>{item.quantity}</td>
                <th scope="row" className={`${CELL} font-medium`}>
                  {assetLabel(item)}
                  {item.substituteFor.map(({ asset, quantity }) => (
                    <div key={asset.id} className="text-xs font-normal text-gray-500 dark:text-neutral-400">
                      {quantity} for {assetLabel(asset)}
                    </div>
                  ))}
                </th>
                <td className={CELL}>{item.shelf ?? BLANK}</td>
                <td className={CELL}>{item.department ?? BLANK}</td>
                <td className={CELL}>
                  <TickBox />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// Shows the sheet exactly as the API sends it: merging and ordering are decided there.
export default function PullSheet({ sheet }) {
  const { storages, shortages, hasGearWindow } = sheet;
  const overbooked = storages.flatMap((storage) => storage.items).filter((item) => item.overbooked);

  if (storages.length === 0 && shortages.length === 0) {
    return <p className={`${sheetCard} text-sm text-gray-600 dark:text-neutral-300`}>Nothing to pull yet. Add requirements on the event page.</p>;
  }

  return (
    <div className="space-y-4">
      {overbooked.length > 0 && (
        <p role="note" className={`${NOTICE} border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300`}>
          Overbooked: {overbooked.map(assetLabel).join(", ")}. More is reserved than is free for
          these dates. Fix it on the event page.
        </p>
      )}
      {!hasGearWindow && storages.length > 0 && (
        <p className={`${NOTICE} border-gray-200 bg-gray-50 text-gray-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300`}>
          This event is missing a start or end date, so overbooking could not be checked.
        </p>
      )}
      {storages.map((storage) => (
        <StorageTable key={storage.id ?? "unknown"} storage={storage} />
      ))}
      {shortages.length > 0 && (
        <section className={sheetCard}>
          <h2 className={HEADING}>Source / hire</h2>
          <ul className="space-y-2 text-sm text-gray-900 dark:text-neutral-100">
            {shortages.map((shortage) => (
              <li key={shortage.id} className="break-inside-avoid break-words">
                {shortage.quantity} × {lineTargetName(shortage)}
                {shortage.notes && <span className="text-gray-500 dark:text-neutral-400"> · {shortage.notes}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
