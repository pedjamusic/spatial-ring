// Class strings shared by the requirement components. Every control gets the same visible focus ring.
export const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";
const BUTTON =
  "inline-flex cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60";

export const secondaryButton = `${BUTTON} ${focusRing} border-gray-300 bg-white text-gray-700 hover:bg-gray-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800`;

export const primaryButton = `${BUTTON} ${focusRing} shadow-glow border-blue-600 bg-blue-600 text-white shadow-blue-600/50 hover:bg-blue-500`;

export const dangerButton = `${BUTTON} ${focusRing} border-red-300 bg-white text-red-700 hover:bg-red-50 dark:border-red-900 dark:bg-neutral-900 dark:text-red-400 dark:hover:bg-neutral-800`;

export const labelText = "text-sm text-gray-700 dark:text-neutral-200";
