import { useEffect, useRef, useState } from "react";
import { Button, Menu, MenuItem, MenuTrigger, Popover } from "react-aria-components";
import { toast } from "../../lib/toast";
import { requirementsApi } from "./requirementsApi";
import { assetLabel, lineTargetName, stillShort } from "./lineRules";
import { secondaryButton } from "./styles";

// Candidates are fetched on every open and dropped on close: free counts go stale as soon as
// anyone else reserves, so a cached list could offer gear that is already gone.
export default function ReserveMenu({ eventId, line, hasGearWindow, disabled, onReserve }) {
  const [candidates, setCandidates] = useState(null);
  const controllerRef = useRef(null);
  const targetName = lineTargetName(line);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const handleOpenChange = async (isOpen) => {
    controllerRef.current?.abort();
    setCandidates(null);
    if (!isOpen) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      const result = await requirementsApi.candidates(eventId, line.id, { signal: controller.signal });
      if (!controller.signal.aborted) setCandidates(result.data);
    } catch (err) {
      if (controller.signal.aborted || err.name === "AbortError") return;
      toast.error(err.message || "Failed to load available gear");
      setCandidates([]);
    }
  };

  const handleAction = (key) => {
    const candidate = candidates?.find((c) => c.id === key);
    if (candidate) onReserve(candidate);
  };

  const canReserve = hasGearWindow && stillShort(line) > 0;

  return (
    <MenuTrigger onOpenChange={handleOpenChange}>
      <Button
        aria-label={`Reserve for ${targetName}`}
        isDisabled={disabled || !canReserve}
        className={secondaryButton}
      >
        Reserve
      </Button>
      <Popover
        placement="bottom start"
        className="flex w-72 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-gray-200 bg-gray-50/50 shadow-xl backdrop-blur-sm dark:border-neutral-700 dark:bg-neutral-800/50"
      >
        <Menu
          aria-label={`Reserve gear for ${targetName}`}
          items={candidates ?? []}
          onAction={handleAction}
          renderEmptyState={() => (
            <p className="px-3 py-2 text-sm text-gray-600 dark:text-neutral-300">
              {candidates === null ? "Loading..." : "Nothing fits this line"}
            </p>
          )}
          className="min-h-0 flex-1 overflow-auto p-2 outline-none"
        >
          {(candidate) => {
            const none = candidate.free <= 0;
            const freeText = none ? "None free" : `${candidate.free} free`;
            return (
              <MenuItem
                id={candidate.id}
                textValue={`${assetLabel(candidate)}, ${freeText}`}
                isDisabled={none}
                className="flex cursor-pointer items-center justify-between gap-3 rounded px-3 py-2 text-sm text-gray-700 outline-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-60 data-[focused]:bg-gray-300/50 dark:text-gray-200 dark:data-[focused]:bg-neutral-600/25"
              >
                <span className="min-w-0 break-words">{assetLabel(candidate)}</span>
                <span className="shrink-0 text-xs text-gray-500 dark:text-neutral-400">{freeText}</span>
              </MenuItem>
            );
          }}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
