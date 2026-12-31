// Class strings shared by the requirement components. Every control gets the same visible focus ring.
export const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";
const BUTTON = `${focusRing} inline-flex cursor-pointer items-center justify-center rounded-xl border text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60`;
// Size is kept apart from BUTTON: two paddings or heights on one element would be settled by stylesheet order.
const BUTTON_SIZE = "px-3 py-2";
const SECONDARY =
  "border-gray-300 bg-white text-gray-700 hover:bg-gray-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800";

export const secondaryButton = `${BUTTON} ${BUTTON_SIZE} ${SECONDARY}`;

// For the buttons inside a gear line, which has to stay short.
export const smallSecondaryButton = `${BUTTON} h-8 px-2.5 ${SECONDARY}`;

export const iconButton = `${BUTTON} size-8 shrink-0 ${SECONDARY}`;

// Not built on BUTTON: a bare X that reads as part of the text before it.
// The media query hides it only where there is hover to bring it back: on a touch screen it always shows.
export const removeButton = `${focusRing} inline-flex size-7 cursor-pointer items-center justify-center rounded-lg align-middle text-red-700 hover:bg-red-100 disabled:cursor-not-allowed dark:text-red-400 dark:hover:bg-red-900/40 [@media(hover:hover)]:opacity-0 group-hover/item:opacity-100 focus-visible:opacity-100`;

export const primaryButton = `${BUTTON} ${BUTTON_SIZE} shadow-glow border-blue-600 bg-blue-600 text-white shadow-blue-600/50 hover:bg-blue-500`;

export const popoverSurface =
  "overflow-hidden rounded-xl border border-gray-200 bg-gray-50/50 shadow-xl backdrop-blur-sm dark:border-neutral-700 dark:bg-neutral-800/50";

// Disabled is a colour and not opacity: a disabled row can say why, and that has to stay readable.
const MENU_ITEM =
  "flex cursor-pointer items-center justify-between gap-3 rounded px-3 py-2 text-sm outline-none data-[disabled]:cursor-not-allowed data-[disabled]:text-gray-500 data-[focused]:bg-gray-300/50 dark:data-[disabled]:text-neutral-400 dark:data-[focused]:bg-neutral-600/25";

export const menuItem = `${MENU_ITEM} text-gray-700 dark:text-gray-200`;

export const dangerMenuItem = `${MENU_ITEM} text-red-700 dark:text-red-400`;

export const card =
  "not-dark:shadow rounded-xl border border-gray-300 bg-white p-6 dark:border-neutral-700/50 dark:bg-neutral-800/50";

// On paper the card's box is wasted ink and width, and a border splits badly at a page break.
export const sheetCard = `${card} print:rounded-none print:border-0 print:p-0 print:shadow-none`;

export const emptyNote =
  "rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300";

export const sectionHeading = "text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-neutral-400";

export const labelText = "text-sm text-gray-700 dark:text-neutral-200";
