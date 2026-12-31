import { useEffect, useRef, useState } from "react";
import {
  Autocomplete,
  Button,
  Input,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
  TextField,
} from "react-aria-components";
import { inputClasses } from "../../lib/formStyles";
import { matchesTyped } from "../../lib/matchesTyped";
import { toast } from "../../lib/toast";
import { secondaryButton } from "./styles";
import { LOAD_STATUS } from "./useLines";

// Disabled is a colour and not opacity: a disabled row can say why, and that has to stay readable.
export function LoadOnOpenMenuItem(props) {
  return (
    <MenuItem
      {...props}
      className="flex cursor-pointer items-center justify-between gap-3 rounded px-3 py-2 text-sm text-gray-700 outline-none data-[disabled]:cursor-not-allowed data-[disabled]:text-gray-500 data-[focused]:bg-gray-300/50 dark:text-gray-200 dark:data-[disabled]:text-neutral-400 dark:data-[focused]:bg-neutral-600/25"
    />
  );
}

// A menu whose items are fetched on every open and dropped on close, so it never offers a stale list.
export default function LoadOnOpenMenu({
  buttonLabel,
  ariaLabel,
  menuLabel,
  isDisabled,
  isPending,
  load,
  failureMessage,
  emptyText,
  searchLabel,
  children,
}) {
  const [list, setList] = useState({ status: LOAD_STATUS.LOADING });
  const controllerRef = useRef(null);
  const items = list.status === LOAD_STATUS.READY ? list.items : [];

  useEffect(() => () => controllerRef.current?.abort(), []);

  const handleOpenChange = async (isOpen) => {
    controllerRef.current?.abort();
    setList({ status: LOAD_STATUS.LOADING });
    if (!isOpen) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      const result = await load(controller.signal);
      if (!controller.signal.aborted) setList({ status: LOAD_STATUS.READY, items: result });
    } catch (err) {
      if (controller.signal.aborted || err.name === "AbortError") return;
      toast.error(err.message || failureMessage);
      setList({ status: LOAD_STATUS.ERROR });
    }
  };

  const emptyMessage = {
    [LOAD_STATUS.LOADING]: "Loading...",
    [LOAD_STATUS.ERROR]: "Could not load the list",
    // With items loaded, the menu is only empty when the search hides them all.
    [LOAD_STATUS.READY]: items.length ? "Nothing matches" : emptyText,
  }[list.status];

  const menu = (
    <Menu
      aria-label={menuLabel}
      items={items}
      // Rows are cached per item. Without this, a row's onAction would keep the props of its first render.
      dependencies={[children]}
      renderEmptyState={() => (
        <p className="px-3 py-2 text-sm text-gray-600 dark:text-neutral-300">{emptyMessage}</p>
      )}
      className="min-h-0 flex-1 overflow-auto p-2 outline-none"
    >
      {children}
    </Menu>
  );

  return (
    <MenuTrigger onOpenChange={handleOpenChange}>
      <Button
        aria-label={ariaLabel}
        isDisabled={isDisabled}
        isPending={isPending}
        className={secondaryButton}
      >
        {buttonLabel}
      </Button>
      <Popover
        placement="bottom start"
        // A fixed height with search: a list that shrinks while typing would flip the popover, and the
        // search box with it, to the other side of the button.
        className={`flex w-72 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-gray-200 bg-gray-50/50 shadow-xl backdrop-blur-sm dark:border-neutral-700 dark:bg-neutral-800/50 ${searchLabel ? "h-80" : ""}`}
      >
        {searchLabel ? (
          <Autocomplete filter={matchesTyped}>
            {/* TextField, not SearchField: SearchField's Escape would clear the text instead of closing. */}
            <TextField aria-label={searchLabel} autoFocus className="p-2 pb-0">
              <Input placeholder={searchLabel} className={inputClasses(false)} />
            </TextField>
            {menu}
          </Autocomplete>
        ) : (
          menu
        )}
      </Popover>
    </MenuTrigger>
  );
}
