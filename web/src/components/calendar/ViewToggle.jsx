import { List, CalendarDays, Calendar } from "../icons";

const VIEW_OPTIONS = [
  { value: "table", label: "Table", Icon: List },
  { value: "month", label: "Month", Icon: CalendarDays },
  { value: "year", label: "Year", Icon: Calendar },
];

export default function ViewToggle({ value, onChange }) {
  return (
    <div className="shadow-2xs inline-flex rounded-xl" role="group">
      {VIEW_OPTIONS.map(({ value: v, label, Icon }, i) => {
        const active = value === v;
        const first = i === 0;
        const last = i === VIEW_OPTIONS.length - 1;
        return (
          <button
            key={v}
            type="button"
            onClick={() => onChange(v)}
            aria-pressed={active}
            className={[
              "inline-flex items-center gap-x-1.5 px-3 py-2 text-sm font-medium",
              first && "rounded-l-md",
              last && "rounded-r-md",
              !first && "-ml-px",
              active
                ? "shadow-glow border border-blue-600 bg-blue-600 text-white shadow-blue-600/50"
                : "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <Icon size={16} />
            {/* On phones only the icon shows, so this text is the button's only name. */}
            <span className="max-sm:sr-only">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
