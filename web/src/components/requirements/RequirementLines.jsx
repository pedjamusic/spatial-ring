import { useCallback, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import LoadingSpinner from "../LoadingSpinner";
import { toast } from "../../lib/toast";
import { requirementsApi } from "./requirementsApi";
import AddGearLineForm from "./AddGearLineForm";
import AccessorySuggestions from "./AccessorySuggestions";
import AddFromMenu from "./AddFromMenu";
import RequirementLine from "./RequirementLine";
import LoadError from "./LoadError";
import { LOAD_STATUS, useLines } from "./useLines";
import { autoFillMessage, stillShort } from "./lineRules";
import { card, emptyNote, focusRing, secondaryButton, sectionHeading } from "./styles";

export default function RequirementLines({ eventId }) {
  const [filling, setFilling] = useState(false);
  const headingRef = useRef(null);
  const location = useLocation();

  const { result, status, reload, retry } = useLines(requirementsApi.list, eventId, "Failed to load requirements");
  const lines = result?.data ?? [];
  const hasGearWindow = Boolean(result?.hasGearWindow);

  // Stable: AccessorySuggestions calls it from an effect cleanup.
  const focusHeading = useCallback(() => headingRef.current?.focus(), []);
  const accessories = result?.accessories ?? [];

  const anyShort = lines.some((line) => stillShort(line) > 0);

  const handleAutoFill = async () => {
    // The button turns disabled, which would drop focus to <body>.
    focusHeading();
    setFilling(true);
    try {
      const { variant, message } = autoFillMessage(await requirementsApi.autoFill(eventId));
      toast[variant](message);
    } catch (err) {
      toast.error(err.message || "Failed to auto-fill");
    }
    await reload();
    setFilling(false);
  };

  return (
    <section className={card}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className={`${sectionHeading} ${focusRing}`}
        >
          Requirements
        </h2>
        {status === LOAD_STATUS.READY && (
          // The negative margin keeps the taller buttons from pushing the content below the heading down.
          // Not on a phone: there they wrap onto their own line and need the room.
          <div className="ml-auto flex flex-wrap justify-end gap-2 sm:-my-2.5">
            <AddFromMenu eventId={eventId} onAdded={reload} />
            {/* The state goes along so that coming back keeps the event page's own Back target. */}
            <Link to={`/admin/events/${eventId}/pull-sheet`} state={location.state} className={secondaryButton}>
              Pull sheet
            </Link>
            <button
              type="button"
              disabled={filling || !hasGearWindow || !anyShort}
              onClick={handleAutoFill}
              className={secondaryButton}
            >
              {filling ? "Filling..." : "Auto-fill"}
            </button>
          </div>
        )}
      </div>

      {status === LOAD_STATUS.LOADING && <LoadingSpinner label="Loading requirements..." />}

      {status === LOAD_STATUS.ERROR && <LoadError onRetry={retry}>Could not load the requirements.</LoadError>}

      {status === LOAD_STATUS.READY && (
        <>
          {!hasGearWindow && (
            <p className="mb-4 text-sm text-gray-600 dark:text-neutral-300">
              Give this event start and end dates to reserve gear.
            </p>
          )}
          <AddGearLineForm
            onCreate={(body) => requirementsApi.create(eventId, body)}
            submitLabel="Add requirement"
            onAdded={reload}
          />
          {accessories.length > 0 && (
            <AccessorySuggestions
              eventId={eventId}
              accessories={accessories}
              onAdded={reload}
              onGone={focusHeading}
            />
          )}
          {lines.length === 0 ? (
            <div className={emptyNote}>
              Nothing on the list yet. Add what you need, then reserve the actual gear on each line.
            </div>
          ) : (
            <ul className="grid gap-3">
              {lines.map((line) => (
                <RequirementLine
                  key={line.id}
                  eventId={eventId}
                  line={line}
                  hasGearWindow={hasGearWindow}
                  onChanged={reload}
                  onDeleted={focusHeading}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
