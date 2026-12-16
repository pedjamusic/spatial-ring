import { useEffect, useState } from "react";
import { resource } from "@/lib/api";
import { toast } from "@/lib/toast";
import EventCardGrid from "@/components/cards/EventCardGrid";

const MAX_UPCOMING_EVENTS = 4;

export function UpcomingEventsContainer() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        setLoading(true);
        const res = await resource("events").list({
          scope: "active",
          limit: MAX_UPCOMING_EVENTS,
        });
        const allEvents = res.data || [];

        if (active) {
          const now = new Date();
          // The API already sorts by start date, soonest first, with undated
          // events last, so they never push a dated one out of the limit.
          // Scope "active" still includes undated events, which this widget
          // must not show, hence the filter.
          const upcoming = allEvents.filter((e) => {
            // Include events that haven't started yet OR are currently ongoing
            const startsAt = e.startsAt ? new Date(e.startsAt) : null;
            const endsAt = e.endsAt ? new Date(e.endsAt) : null;

            // Future event: startsAt is in the future
            if (startsAt && startsAt >= now) return true;

            // Ongoing event: startsAt is in the past but endsAt is in the future
            if (startsAt && startsAt < now && endsAt && endsAt >= now)
              return true;

            return false;
          });

          setEvents(upcoming);
        }
      } catch (err) {
        if (active) {
          console.error("Failed to fetch upcoming events:", err);
          setError(err.message);
          toast.error("Failed to load upcoming events");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-[200px] items-center justify-center">
        <div className="text-gray-500">Loading upcoming events...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">
        <p className="font-semibold">Error loading events</p>
        <p className="text-sm">{error}</p>
      </div>
    );
  }

  return <EventCardGrid events={events} linkState={{ returnTo: "/admin" }} />;
}
