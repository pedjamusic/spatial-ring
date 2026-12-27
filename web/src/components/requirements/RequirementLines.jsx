import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import LoadingSpinner from "../LoadingSpinner";
import { toast } from "../../lib/toast";
import { requirementsApi } from "./requirementsApi";
import AddRequirementForm from "./AddRequirementForm";
import RequirementLine from "./RequirementLine";
import { autoFillMessage, stillShort } from "./lineRules";
import { card, focusRing, secondaryButton, sectionHeading } from "./styles";

const LOAD_STATUS = { LOADING: "loading", READY: "ready", ERROR: "error" };

export default function RequirementLines({ eventId }) {
  const [lines, setLines] = useState([]);
  const [hasGearWindow, setHasGearWindow] = useState(false);
  const [status, setStatus] = useState(LOAD_STATUS.LOADING);
  const [filling, setFilling] = useState(false);
  const controllerRef = useRef(null);
  const headingRef = useRef(null);
  const location = useLocation();

  // Resolves when the request settles. A newer load aborts the older one, so a slow earlier
  // response can never overwrite fresher lines. After the first load a failed refresh keeps the
  // list on screen and only toasts.
  const load = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      const result = await requirementsApi.list(eventId, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setLines(result.data);
      setHasGearWindow(Boolean(result.hasGearWindow));
      setStatus(LOAD_STATUS.READY);
    } catch (err) {
      if (controller.signal.aborted || err.name === "AbortError") return;
      toast.error(err.message || "Failed to load requirements");
      setStatus((current) => (current === LOAD_STATUS.READY ? current : LOAD_STATUS.ERROR));
    }
  }, [eventId]);

  useEffect(() => {
    (async () => {
      await load();
    })();
    return () => controllerRef.current?.abort();
  }, [load]);

  const retry = () => {
    setStatus(LOAD_STATUS.LOADING);
    load();
  };

  const focusHeading = () => headingRef.current?.focus();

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
    await load();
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

      {status === LOAD_STATUS.ERROR && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-300 bg-red-100 px-4 py-3 text-sm text-red-700">
          <span>Could not load the requirements.</span>
          <button type="button" onClick={retry} className={secondaryButton}>
            Retry
          </button>
        </div>
      )}

      {status === LOAD_STATUS.READY && (
        <>
          {!hasGearWindow && (
            <p className="mb-4 text-sm text-gray-600 dark:text-neutral-300">
              Give this event start and end dates to reserve gear.
            </p>
          )}
          <AddRequirementForm eventId={eventId} onAdded={load} />
          {lines.length === 0 ? (
            <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300">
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
                  onChanged={load}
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
