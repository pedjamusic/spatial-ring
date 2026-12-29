import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { PageHeader } from "../components/layout/PageHeader";
import { H1 } from "../components/typography/H1";
import LoadingSpinner from "../components/LoadingSpinner";
import Checklist from "../components/requirements/Checklist";
import LoadError from "../components/requirements/LoadError";
import { requirementsApi } from "../components/requirements/requirementsApi";
import { secondaryButton } from "../components/requirements/styles";
import { resource } from "../lib/api";
import { REQUEST_TIMEOUT_MS } from "../lib/connection";

export default function EventChecklistPage() {
  const { id } = useParams();
  const location = useLocation();
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    (async () => {
      try {
        const [event, sheet] = await Promise.all([
          resource("events").get(id, { signal }),
          requirementsApi.pullSheet(id, { signal }),
        ]);
        if (!cancelled) setResult({ id, event, sheet });
      } catch {
        if (!cancelled) setResult({ id, failed: true });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, attempt]);

  function retry() {
    setResult(null);
    setAttempt((current) => current + 1);
  }

  // A result for another event counts as still loading, so one event's gear never shows under another.
  if (result?.id !== id) return <LoadingSpinner label="Loading checklist..." />;

  const { event, sheet, failed } = result;

  return (
    <div className="grid grid-cols-1 gap-y-4">
      <PageHeader />

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <H1>Checklist</H1>
        <Link to={`/admin/events/${id}/pull-sheet`} state={location.state} className={secondaryButton}>
          Back to pull sheet
        </Link>
      </div>

      {failed ? (
        <LoadError onRetry={retry}>Could not load the checklist.</LoadError>
      ) : (
        <>
          <p className="break-words text-lg font-semibold text-gray-900 dark:text-gray-100">{event.name}</p>
          <Checklist eventId={id} initialSheet={sheet} />
        </>
      )}
    </div>
  );
}
