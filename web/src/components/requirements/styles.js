// Class strings shared by the requirement components. Every control gets the same visible focus ring.
export const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";
const BUTTON =
  "inline-flex cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60";

export const secondaryButton = `${BUTTON} ${focusRing} border-gray-300 bg-white text-gray-700 hover:bg-gray-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800`;

export const primaryButton = `${BUTTON} ${focusRing} shadow-glow border-blue-600 bg-blue-600 text-white shadow-blue-600/50 hover:bg-blue-500`;

export const dangerButton = `${BUTTON} ${focusRing} border-red-300 bg-white text-red-700 hover:bg-red-50 dark:border-red-900 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-neutral-800`;

export const card =
  "not-dark:shadow rounded-xl border border-gray-300 bg-white p-6 dark:border-neutral-700/50 dark:bg-neutral-800/50";

// On paper the card's box is wasted ink and width, and a border splits badly at a page break.
export const sheetCard = `${card} print:rounded-none print:border-0 print:p-0 print:shadow-none`;

export const emptyNote =
  "rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300";

export const sectionHeading = "text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-neutral-400";

export const labelText = "text-sm text-gray-700 dark:text-neutral-200";
