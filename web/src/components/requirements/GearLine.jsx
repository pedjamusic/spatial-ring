import { useId, useState } from "react";
import { toast } from "../../lib/toast";
import { inputClasses } from "../../lib/formStyles";
import { lineTargetName, MIN_QUANTITY, parseQuantity } from "./lineRules";
import { dangerButton, focusRing, labelText, primaryButton, secondaryButton } from "./styles";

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

  return (
    <li
      ref={setItem}
      tabIndex={-1}
      className={`rounded-xl border border-gray-200 p-4 dark:border-neutral-700 ${focusRing}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-48">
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
        <div className="flex shrink-0 items-center gap-3">{status}</div>
      </div>

      {renderList?.({ busy, run })}

      {editing ? (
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
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {renderActions?.({ busy, run })}
          <button
            type="button"
            disabled={busy}
            onClick={startEditing}
            aria-label={`Edit ${name}`}
            className={secondaryButton}
          >
            Edit
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleDelete}
            aria-label={`Delete ${name}`}
            className={dangerButton}
          >
            Delete
          </button>
        </div>
      )}
    </li>
  );
}
