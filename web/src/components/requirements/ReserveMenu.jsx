import LoadOnOpenMenu, { LoadOnOpenMenuItem } from "./LoadOnOpenMenu";
import { requirementsApi } from "./requirementsApi";
import { assetLabel, lineTargetName, notReturnedLead, stillShort } from "./lineRules";
import { smallSecondaryButton } from "./styles";

// Fetching on every open matters here: free counts go stale as soon as anyone else reserves,
// so a cached list could offer gear that is already gone.
export default function ReserveMenu({ eventId, line, hasGearWindow, disabled, onReserve }) {
  const targetName = lineTargetName(line);

  const loadCandidates = async (signal) =>
    (await requirementsApi.candidates(eventId, line.id, { signal })).data;

  // A covered line has nothing to reserve, and the button would only take room.
  if (stillShort(line) === 0) return null;

  return (
    <LoadOnOpenMenu
      buttonLabel="Reserve"
      ariaLabel={`Reserve for ${targetName}`}
      menuLabel={`Reserve gear for ${targetName}`}
      isDisabled={disabled || !hasGearWindow}
      // ml-auto puts it at the right end of the status row on a phone; on wider screens there is no spare room to take.
      buttonClassName={`${smallSecondaryButton} ml-auto`}
      load={loadCandidates}
      failureMessage="Failed to load available gear"
      emptyText="Nothing fits this line"
    >
      {(candidate) => {
        const none = candidate.free <= 0;
        const freeText = none ? "None free" : `${candidate.free} free`;
        const reasons = candidate.notReturned.map(({ event, quantity }) => ({
          id: event.id,
          text: `${notReturnedLead(quantity)} ${event.name}`,
        }));
        return (
          <LoadOnOpenMenuItem
            id={candidate.id}
            textValue={[assetLabel(candidate), freeText, ...reasons.map((reason) => reason.text)].join(", ")}
            isDisabled={none}
            onAction={() => onReserve(candidate)}
          >
            <span className="min-w-0 break-words">
              {assetLabel(candidate)}
              {reasons.map((reason) => (
                <span key={reason.id} className="block text-xs text-gray-500 dark:text-neutral-400">
                  {reason.text}
                </span>
              ))}
            </span>
            <span className="shrink-0 text-xs text-gray-500 dark:text-neutral-400">{freeText}</span>
          </LoadOnOpenMenuItem>
        );
      }}
    </LoadOnOpenMenu>
  );
}
