import LoadOnOpenMenu, { LoadOnOpenMenuItem } from "./LoadOnOpenMenu";
import { requirementsApi } from "./requirementsApi";
import { assetLabel, lineTargetName, stillShort } from "./lineRules";

// Fetching on every open matters here: free counts go stale as soon as anyone else reserves,
// so a cached list could offer gear that is already gone.
export default function ReserveMenu({ eventId, line, hasGearWindow, disabled, onReserve }) {
  const targetName = lineTargetName(line);
  const canReserve = hasGearWindow && stillShort(line) > 0;

  const loadCandidates = async (signal) =>
    (await requirementsApi.candidates(eventId, line.id, { signal })).data;

  return (
    <LoadOnOpenMenu
      buttonLabel="Reserve"
      ariaLabel={`Reserve for ${targetName}`}
      menuLabel={`Reserve gear for ${targetName}`}
      isDisabled={disabled || !canReserve}
      load={loadCandidates}
      failureMessage="Failed to load available gear"
      emptyText="Nothing fits this line"
    >
      {(candidate) => {
        const none = candidate.free <= 0;
        const freeText = none ? "None free" : `${candidate.free} free`;
        return (
          <LoadOnOpenMenuItem
            id={candidate.id}
            textValue={`${assetLabel(candidate)}, ${freeText}`}
            isDisabled={none}
            onAction={() => onReserve(candidate)}
          >
            <span className="min-w-0 break-words">{assetLabel(candidate)}</span>
            <span className="shrink-0 text-xs text-gray-500 dark:text-neutral-400">{freeText}</span>
          </LoadOnOpenMenuItem>
        );
      }}
    </LoadOnOpenMenu>
  );
}
