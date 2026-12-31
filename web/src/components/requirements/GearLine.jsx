import { useId, useState } from "react";
import { Button, Menu, MenuItem, MenuTrigger, Popover } from "react-aria-components";
import { Ellipsis } from "../icons";
import { toast } from "../../lib/toast";
import { inputClasses } from "../../lib/formStyles";
import { lineTargetName, MIN_QUANTITY, parseQuantity } from "./lineRules";
import {
  dangerMenuItem,
  focusRing,
  iconButton,
  labelText,
  menuItem,
  popoverSurface,
  primaryButton,
  secondaryButton,
} from "./styles";

// One line of a gear list: a requirement on an event, or an item of a kit.
// noun names the line in the delete confirm and in failure messages. onUpdate(body) and onRemove()
// store the change; onChanged reloads the lines and resolves when done; onDeleted runs after the line is gone.
// renderList and renderActions get { busy, run }, so what they add behaves like the line's own buttons.
export default function GearLine({
  line,
  noun,
  status,
  minQuantity = MIN_QUANTITY,
  minReason = "",
  deleteWarning = "",
  onUpdate,
  onRemove,
  onChanged,
  onDeleted,
  renderList,
  renderActions,
}) {
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [quantity, setQuantity] = useState("");
  const [notes, setNotes] = useState("");
  // State and not useRef: run reads it and is handed to the slots during render, which lint forbids for a ref.
  const [item, setItem] = useState(null);
  const quantityId = useId();
  const notesId = useId();

  const name = lineTargetName(line);
  const hint = line.asset ? "Specific item" : "Any of this kind";

  // Pressed buttons vanish or turn disabled, which would drop focus to <body>; the line itself is the stable place.
  const focusLine = () => item?.focus();

  // Runs one mutation. On failure the server's message is shown and the lines are reloaded anyway:
  // a 409 means our picture of the line is stale. Returns whether the mutation succeeded.
  const run = async (task, failureMessage) => {
    focusLine();
    setBusy(true);
    let ok = false;
    try {
      await task();
      ok = true;
    } catch (err) {
      toast.error(err.message || failureMessage);
    }
    await onChanged();
    setBusy(false);
    const active = document.activeElement;
    if (!active || !item?.contains(active)) focusLine();
    return ok;
  };

  const startEditing = () => {
    setQuantity(String(line.quantity));
    setNotes(line.notes ?? "");
    setEditing(true);
  };

  const cancelEditing = () => {
    focusLine();
    setEditing(false);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const parsed = parseQuantity(quantity, minQuantity);
    if (parsed === null) {
      toast.warning(`Enter a whole number, at least ${minQuantity}${minReason}.`);
      return;
    }
    const ok = await run(() => onUpdate({ quantity: parsed, notes: notes.trim() || null }), `Failed to save ${noun}`);
    if (ok) setEditing(false);
  };

  const handleDelete = async () => {
    if (!confirm(`Delete the ${noun} "${name}"?${deleteWarning}`)) return;
    const ok = await run(onRemove, `Failed to delete ${noun}`);
    if (ok) onDeleted();
  };

  // While the menu is open react-aria makes the page outside it inert and pulls focus back into the menu, so the
  // edit field could not take focus and run could not move it to the line. The timeout lets the menu close first.
  const afterMenuCloses = (action) => () => setTimeout(action);

  return (
    <li
      ref={setItem}
      tabIndex={-1}
      className={`rounded-xl border border-gray-200 px-3 py-2 dark:border-neutral-700 ${focusRing}`}
    >
      {/* On a phone the status wraps onto its own row: beside the name it would leave the name too little room. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:flex-nowrap">
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-medium text-gray-900 dark:text-gray-100">
            {name}{" "}
            <span className="text-xs font-normal text-gray-500 dark:text-neutral-400">{hint}</span>
          </p>
          {line.notes && !editing && (
            <p className="mt-1 whitespace-pre-line break-words text-sm text-gray-600 dark:text-neutral-300">
              {line.notes}
            </p>
          )}
        </div>
        <div className="order-last flex w-full flex-wrap items-center gap-2 whitespace-nowrap sm:order-none sm:w-auto sm:flex-nowrap sm:gap-x-3">
          {status}
          {!editing && renderActions?.({ busy, run })}
        </div>
        {!editing && (
          <MenuTrigger>
            <Button aria-label={`More actions for ${name}`} isDisabled={busy} className={iconButton}>
              <Ellipsis size={16} aria-hidden="true" />
            </Button>
            <Popover placement="bottom end" className={`w-40 ${popoverSurface}`}>
              <Menu aria-label={`Actions for ${name}`} className="p-2 outline-none">
                <MenuItem onAction={afterMenuCloses(startEditing)} className={menuItem}>
                  Edit
                </MenuItem>
                <MenuItem onAction={afterMenuCloses(handleDelete)} className={dangerMenuItem}>
                  Delete
                </MenuItem>
              </Menu>
            </Popover>
          </MenuTrigger>
        )}
      </div>

      {renderList?.({ busy, run })}

      {editing && (
        <form onSubmit={handleSave} className="mt-3 grid gap-3 sm:grid-cols-[8rem_1fr]">
          <div>
            <label htmlFor={quantityId} className={labelText}>
              How many<span className="sr-only"> for {name}</span>
            </label>
            <input
              id={quantityId}
              type="number"
              min={minQuantity}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              disabled={busy}
              autoFocus
              className={`mt-1 ${inputClasses(false)}`}
            />
          </div>
          <div>
            <label htmlFor={notesId} className={labelText}>
              Notes<span className="sr-only"> for {name}</span>
            </label>
            <input
              id={notesId}
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={busy}
              className={`mt-1 ${inputClasses(false)}`}
            />
          </div>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button type="submit" disabled={busy} aria-label={`Save changes to ${name}`} className={primaryButton}>
              {busy ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={cancelEditing}
              aria-label={`Cancel editing ${name}`}
              className={secondaryButton}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </li>
  );
}
