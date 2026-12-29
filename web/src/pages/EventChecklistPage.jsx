import { useEffect, useState, useSyncExternalStore } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { PageHeader } from "../components/layout/PageHeader";
import { H1 } from "../components/typography/H1";
import LoadingSpinner from "../components/LoadingSpinner";
import Checklist from "../components/requirements/Checklist";
import LoadError from "../components/requirements/LoadError";
import {
  getChecklist,
  isLoginNeeded,
  isOutdated,
  isStalled,
  markOutdated,
  subscribe,
  sync,
  watch,
} from "../components/requirements/checklistQueue";
import { secondaryButton } from "../components/requirements/styles";

// On a bad signal a request takes 15 s to give up: the saved checklist doesn't wait for it.
const OPEN_WAIT_MS = 4000;

export default function EventChecklistPage() {
  const { id } = useParams();
  const location = useLocation();
  const record = useSyncExternalStore(subscribe, () => getChecklist(id));
  const stalled = useSyncExternalStore(subscribe, () => isStalled(id));
  const outdated = useSyncExternalStore(subscribe, () => isOutdated(id));
  const loginNeeded = useSyncExternalStore(subscribe, isLoginNeeded);
  const [openedId, setOpenedId] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer;
    const open = () => {
      // Or the timer would call a list old that has just loaded.
      clearTimeout(timer);
      if (!cancelled) setOpenedId(id);
    };
    const run = sync(id, { reload: true });
    // With nothing saved on the phone there is nothing to show until the run ends.
    if (getChecklist(id)) {
      timer = setTimeout(() => {
        // The load is still hanging, so what opens is the old list.
        markOutdated(id);
        open();
      }, OPEN_WAIT_MS);
    }
    run.then(open);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [id, attempt]);

  useEffect(() => watch(id), [id]);

  function retry() {
    setOpenedId(null);
    setAttempt((current) => current + 1);
  }

  // Another event counts as still loading, so one event's gear never shows under another.
  if (openedId !== id) return <LoadingSpinner label="Loading checklist..." />;

  return (
    <div className="grid grid-cols-1 gap-y-4">
      <PageHeader />

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <H1>Checklist</H1>
        <Link to={`/admin/events/${id}/pull-sheet`} state={location.state} className={secondaryButton}>
          Back to pull sheet
        </Link>
      </div>

      {!record ? (
        <LoadError onRetry={retry}>Could not load the checklist.</LoadError>
      ) : (
        <>
          <p className="break-words text-lg font-semibold text-gray-900 dark:text-gray-100">{record.name}</p>
          <Checklist
            eventId={id}
            checklist={record}
            stalled={stalled}
            outdated={outdated}
            loginNeeded={loginNeeded}
          />
        </>
      )}
    </div>
  );
}
