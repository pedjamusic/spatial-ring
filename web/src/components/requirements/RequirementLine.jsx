import { useId, useRef, useState } from "react";
import Badge from "../ui/Badge";
import { toast } from "../../lib/toast";
import { inputClasses } from "../../lib/formStyles";
import { requirementsApi } from "./requirementsApi";
import { assetLabel, lineStatus, lineTargetName, MIN_QUANTITY, parseQuantity, quantityToSet } from "./lineRules";
import ReserveMenu from "./ReserveMenu";
import { dangerButton, focusRing, labelText, primaryButton, secondaryButton } from "./styles";

// onChanged reloads the lines and resolves when done; onDeleted runs after the line is gone.
export default function RequirementLine({ eventId, line, hasGearWindow, onChanged, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [quantity, setQuantity] = useState("");
  const [notes, setNotes] = useState("");
  const itemRef = useRef(null);
  const quantityId = useId();
  const notesId = useId();

  const name = lineTargetName(line);
  const status = lineStatus(line, hasGearWindow);
  const minQuantity = Math.max(MIN_QUANTITY, line.covered);
  const hint = line.asset ? "Specific item" : "Any of this kind";

  // Pressed buttons vanish or turn disabled, which would drop focus to <body>; the line itself is the stable place.
  const focusLine = () => itemRef.current?.focus();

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
    if (!active || !itemRef.current?.contains(active)) focusLine();
    return ok;
  };

  const handleReserve = (candidate) =>
    run(
      () => requirementsApi.setReservation(eventId, line.id, candidate.id, quantityToSet(line, candidate)),
      "Failed to reserve gear",
    );

  const handleRemoveReservation = (reservation) =>
    run(
      () => requirementsApi.removeReservation(eventId, line.id, reservation.assetId),
      "Failed to remove reservation",
    );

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
      const reason = line.covered > 0 ? " (already reserved)" : "";
      toast.warning(`Enter a whole number, at least ${minQuantity}${reason}.`);
      return;
    }
    const ok = await run(
      () => requirementsApi.update(eventId, line.id, { quantity: parsed, notes: notes.trim() || null }),
      "Failed to save requirement",
    );
    if (ok) setEditing(false);
  };

  const handleDelete = async () => {
    const count = line.reservations.length;
    const warning = count
      ? ` Its ${count} reservation${count === 1 ? "" : "s"} will be removed too.`
      : "";
    if (!confirm(`Delete the requirement "${name}"?${warning}`)) return;
    const ok = await run(() => requirementsApi.remove(eventId, line.id), "Failed to delete requirement");
    if (ok) onDeleted();
  };

  return (
    <li
      ref={itemRef}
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
        <div className="flex shrink-0 items-center gap-3">
          <span className="text-sm tabular-nums text-gray-700 dark:text-neutral-200">
            <span aria-hidden="true">
              {line.covered} / {line.quantity}
            </span>
            <span className="sr-only">
              {line.covered} of {line.quantity} reserved
            </span>
          </span>
          <Badge variant={status.variant}>{status.label}</Badge>
        </div>
      </div>

      {line.reservations.length > 0 && (
        <ul className="mt-3 grid gap-2">
          {line.reservations.map((reservation) => (
            <li
              key={reservation.assetId}
              className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-700 dark:text-neutral-200"
            >
              <span className="min-w-0 break-words">
                {assetLabel(reservation.asset)} × {reservation.quantity}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleRemoveReservation(reservation)}
                aria-label={`Remove ${reservation.asset.name} from ${name}`}
                className={secondaryButton}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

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
          <ReserveMenu
            eventId={eventId}
            line={line}
            hasGearWindow={hasGearWindow}
            disabled={busy}
            onReserve={handleReserve}
          />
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
