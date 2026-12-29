import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { PageHeader } from "../components/layout/PageHeader";
import { H1 } from "../components/typography/H1";
import LoadingSpinner from "../components/LoadingSpinner";
import PullSheet from "../components/requirements/PullSheet";
import { requirementsApi } from "../components/requirements/requirementsApi";
import { primaryButton, secondaryButton, sheetCard } from "../components/requirements/styles";
import { resource } from "../lib/api";
import { toast } from "../lib/toast";
import { formatDate, formatDateTime } from "../lib/formatDateTime";

// Without an exact gear time the show's own date stands in. Its time of day says nothing about the gear:
// a show entered as whole days ends at midnight on its last morning.
const gearMoment = (gearAt, showAt) => (gearAt ? formatDateTime(gearAt) : formatDate(showAt));

// Here and not in index.css so it applies only while this page is mounted: other pages keep the browser's own paper settings.
const PAGE_STYLE = "@page { size: A4; margin: 12mm; }";

export default function EventPullSheetPage() {
  const { id } = useParams();
  const location = useLocation();
  const [result, setResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    (async () => {
      try {
        const [event, sheet] = await Promise.all([
          resource("events").get(id, { signal }),
          requirementsApi.pullSheet(id, { signal }),
        ]);
        if (!signal.aborted) setResult({ id, event, sheet });
      } catch (err) {
        if (signal.aborted || err.name === "AbortError") return;
        toast.error(err.message || "Failed to load the pull sheet");
        setResult({ id, failed: true });
      }
    })();
    return () => controller.abort();
  }, [id]);

  // A result for another event counts as still loading, so one event's gear never shows under another.
  if (result?.id !== id) return <LoadingSpinner label="Loading pull sheet..." />;

  const { event, sheet, failed } = result;

  return (
    // Grids and flex boxes split badly across printed pages in some browsers, so paper gets a plain block stack.
    <div className="grid grid-cols-1 gap-y-4 print:block print:space-y-4">
      <style>{PAGE_STYLE}</style>
      <PageHeader />

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <H1>Pull sheet</H1>
        <div className="flex shrink-0 gap-2 print:hidden">
          <Link to={`/admin/events/${id}`} state={location.state} className={secondaryButton}>
            Back to event
          </Link>
          {!failed && (
            <>
              <Link to={`/admin/events/${id}/checklist`} state={location.state} className={secondaryButton}>
                Checklist
              </Link>
              <button type="button" onClick={() => window.print()} className={primaryButton}>
                Print
              </button>
            </>
          )}
        </div>
      </div>

      {failed ? (
        <p className="text-sm text-gray-600 dark:text-neutral-300">
          The pull sheet could not be loaded. Reload the page to try again.
        </p>
      ) : (
        <>
          <section className={sheetCard}>
            <p className="mb-4 break-words text-lg font-semibold text-gray-900 dark:text-gray-100">{event.name}</p>
            <dl className="grid gap-4 sm:grid-cols-3">
              {[
                ["Location", event.location?.name || "Not set"],
                ["Gear out", gearMoment(event.gearOutAt, event.startsAt)],
                ["Gear back", gearMoment(event.gearBackAt, event.endsAt)],
              ].map(([term, value]) => (
                <div key={term}>
                  <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-neutral-500">{term}</dt>
                  <dd className="mt-1 text-sm text-gray-900 dark:text-gray-100">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <PullSheet sheet={sheet} />
        </>
      )}
    </div>
  );
}
