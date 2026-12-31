import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { toast } from "../../lib/toast";
import { X } from "../icons";
import Badge from "../ui/Badge";
import { requirementsApi } from "./requirementsApi";
import {
  assetLabel,
  lineStatus,
  lineTargetName,
  MIN_QUANTITY,
  notReturnedLead,
  quantityToSet,
  undoBlocker,
} from "./lineRules";
import GearLine from "./GearLine";
import ReserveMenu from "./ReserveMenu";
import { focusRing, removeButton } from "./styles";

export default function RequirementLine({ eventId, line, hasGearWindow, onChanged, onDeleted }) {
  const name = lineTargetName(line);
  const status = lineStatus(line, hasGearWindow);
  const reservationCount = line.reservations.length;

  // The toasts are app-wide: an Undo pressed on another page would change data that page doesn't
  // reload, so the line closes its own when it goes. null means the line is gone.
  const undoToasts = useRef(null);
  useEffect(() => {
    undoToasts.current = [];
    return () => {
      undoToasts.current.forEach((key) => toast.close(key));
      undoToasts.current = null;
    };
  }, []);

  const handleReserve = (candidate, run) =>
    run(
      () => requirementsApi.setReservation(eventId, line.id, candidate.id, quantityToSet(line, candidate)),
      "Failed to reserve gear",
    );

  // The X is small and easy to hit by accident: offer Undo, or ask first where Undo could not fully restore it.
  const handleRemoveReservation = async (reservation, run) => {
    const item = `${assetLabel(reservation.asset)} × ${reservation.quantity}`;
    const blocker = undoBlocker(line, reservation, hasGearWindow);
    if (blocker && !confirm(`Remove ${item} from ${name}? This can't be undone, because ${blocker}.`)) return;
    const ok = await run(
      () => requirementsApi.removeReservation(eventId, line.id, reservation.assetId),
      "Failed to remove reservation",
    );
    // The line can also go while the request is still running.
    if (!ok || blocker || !undoToasts.current) return;
    const undo = () =>
      run(async () => {
        // The PUT sets the count, so it would overwrite a newer reservation of the same gear: look first.
        const { data } = await requirementsApi.list(eventId);
        const current = data.find(({ id }) => id === line.id);
        if (current?.reservations.some(({ assetId }) => assetId === reservation.assetId)) {
          throw new Error("This gear is already reserved again, so nothing was changed.");
        }
        await requirementsApi.setReservation(eventId, line.id, reservation.assetId, reservation.quantity);
      }, "Failed to put the gear back");
    const key = toast.success(`Removed ${item} from ${name}.`, { action: { label: "Undo", onPress: undo } });
    undoToasts.current.push(key);
  };

  return (
    <GearLine
      line={line}
      noun="requirement"
      status={
        <>
          <span className="text-sm tabular-nums text-gray-700 dark:text-neutral-200">
            <span aria-hidden="true">
              {line.covered} / {line.quantity}
            </span>
            <span className="sr-only">
              {line.covered} of {line.quantity} reserved
            </span>
          </span>
          <Badge variant={status.variant}>{status.label}</Badge>
        </>
      }
      minQuantity={Math.max(MIN_QUANTITY, line.covered)}
      minReason={line.covered > 0 ? " (already reserved)" : ""}
      deleteWarning={
        reservationCount
          ? ` Its ${reservationCount} reservation${reservationCount === 1 ? "" : "s"} will be removed too.`
          : ""
      }
      onUpdate={(body) => requirementsApi.update(eventId, line.id, body)}
      onRemove={() => requirementsApi.remove(eventId, line.id)}
      onChanged={onChanged}
      onDeleted={onDeleted}
      renderList={({ busy, run }) =>
        reservationCount > 0 && (
          <ul className="mt-1 grid gap-0.5">
            {line.reservations.map((reservation) => (
              <li
                key={reservation.assetId}
                className="group/item break-words text-sm text-gray-700 dark:text-neutral-200"
              >
                {assetLabel(reservation.asset)}{" "}
                {/* nowrap: the X stays beside the quantity when the text wraps on a phone. */}
                <span className="whitespace-nowrap">
                  × {reservation.quantity}{" "}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRemoveReservation(reservation, run)}
                    aria-label={`Remove ${reservation.asset.name} from ${name}`}
                    title="Remove"
                    className={removeButton}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </span>
                {reservation.notReturned.map(({ event, quantity }) => (
                  <p key={event.id} className="text-xs text-gray-500 dark:text-neutral-400">
                    {notReturnedLead(quantity)}{" "}
                    <Link
                      to={`/admin/events/${event.id}/checklist`}
                      className={`text-blue-600 underline dark:text-blue-400 ${focusRing}`}
                    >
                      {event.name}
                    </Link>
                  </p>
                ))}
              </li>
            ))}
          </ul>
        )
      }
      renderActions={({ busy, run }) => (
        <ReserveMenu
          eventId={eventId}
          line={line}
          hasGearWindow={hasGearWindow}
          disabled={busy}
          onReserve={(candidate) => handleReserve(candidate, run)}
        />
      )}
    />
  );
}
