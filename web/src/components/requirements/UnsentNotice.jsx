import { useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { getUnsent, isLoginNeeded, subscribe } from "./checklistQueue";
import LoginLink from "./LoginLink";
import { noticeText } from "./noticeText";
import { card, secondaryButton } from "./styles";

// Ticks not yet saved, told on every page but the checklist (DashboardLayout.jsx).
export default function UnsentNotice() {
  const events = useSyncExternalStore(subscribe, getUnsent);
  const loginNeeded = useSyncExternalStore(subscribe, isLoginNeeded);
  // Once shown it stays until the next page: going away would move the content under a finger.
  const [shown, setShown] = useState(false);
  if (!shown && events.length > 0) setShown(true);

  const logIn = loginNeeded && events.some(({ waiting }) => waiting);
  const open = events.find(({ refused }) => refused) ?? events[0];
  const title = events.length > 1 ? `${events.length} events` : open?.name;

  // The wrapper is always there, so a screen reader announces what changes in it.
  return (
    <div role="status">
      {shown && (
        <div className={`${card} mb-4 text-sm text-gray-900 max-sm:p-3 dark:text-neutral-100 print:hidden`}>
          {/* As high as the button, so the card doesn't shrink when the button and the name go. */}
          <div className="flex min-h-11 items-center gap-3">
            <div className="min-w-0 flex-1">
              {title && <p className="truncate font-semibold">{title}</p>}
              <p>{noticeText(events, loginNeeded)}</p>
            </div>
            {logIn ? (
              <LoginLink />
            ) : (
              open && (
                // Short, so that the text fits on one line on a phone.
                <Link
                  to={`/admin/events/${open.eventId}/checklist`}
                  aria-label="Open checklist"
                  className={`${secondaryButton} min-h-11 shrink-0`}
                >
                  Open
                </Link>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
