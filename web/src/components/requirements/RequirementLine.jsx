import { Link } from "react-router-dom";
import Badge from "../ui/Badge";
import { requirementsApi } from "./requirementsApi";
import {
  assetLabel,
  lineStatus,
  lineTargetName,
  MIN_QUANTITY,
  notReturnedLead,
  quantityToSet,
} from "./lineRules";
import GearLine from "./GearLine";
import ReserveMenu from "./ReserveMenu";
import { focusRing, secondaryButton } from "./styles";

export default function RequirementLine({ eventId, line, hasGearWindow, onChanged, onDeleted }) {
  const name = lineTargetName(line);
  const status = lineStatus(line, hasGearWindow);
  const reservationCount = line.reservations.length;

  const handleReserve = (candidate, run) =>
    run(
      () => requirementsApi.setReservation(eventId, line.id, candidate.id, quantityToSet(line, candidate)),
      "Failed to reserve gear",
    );

  const handleRemoveReservation = (reservation, run) =>
    run(
      () => requirementsApi.removeReservation(eventId, line.id, reservation.assetId),
      "Failed to remove reservation",
    );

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
          <ul className="mt-3 grid gap-2">
            {line.reservations.map((reservation) => (
              <li
                key={reservation.assetId}
                className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-700 dark:text-neutral-200"
              >
                {/* flex-1: a long reason wraps here instead of pushing Remove onto its own row. */}
                <div className="min-w-0 flex-1 break-words">
                  {assetLabel(reservation.asset)} × {reservation.quantity}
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
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleRemoveReservation(reservation, run)}
                  aria-label={`Remove ${reservation.asset.name} from ${name}`}
                  className={secondaryButton}
                >
                  Remove
                </button>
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
