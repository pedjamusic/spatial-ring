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
import { menuItem, popoverSurface, secondaryButton } from "./styles";
import { LOAD_STATUS } from "./useLines";

export function LoadOnOpenMenuItem(props) {
  return <MenuItem {...props} className={menuItem} />;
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
  buttonClassName = secondaryButton,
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
        className={buttonClassName}
      >
        {buttonLabel}
      </Button>
      <Popover
        placement="bottom start"
        // A fixed height with search: a list that shrinks while typing would flip the popover, and the
        // search box with it, to the other side of the button.
        className={`flex w-72 max-w-[calc(100vw-2rem)] flex-col ${popoverSurface} ${searchLabel ? "h-80" : ""}`}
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
