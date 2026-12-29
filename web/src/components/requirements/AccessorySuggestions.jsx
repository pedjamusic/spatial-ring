import { useLayoutEffect, useRef, useState } from "react";
import { toast } from "../../lib/toast";
import { requirementsApi } from "./requirementsApi";
import { assetLabel } from "./lineRules";
import { emptyNote, focusRing, secondaryButton } from "./styles";

// The accessories the listed gear still needs; nothing is added until the planner presses Add.
// onAdded reloads the lines. onGone takes over focus when the block disappears; it must be a stable
// function, because a new one would run the cleanup below while the block is still there.
export default function AccessorySuggestions({ eventId, accessories, onAdded, onGone }) {
  // The list Add was pressed on. Add stays blocked until a newer list arrives: if the refresh fails, the
  // old list still shows what was just added, and a second press would add it twice.
  const [usedList, setUsedList] = useState(null);
  const busy = usedList === accessories;
  const blockRef = useRef(null);
  const headingRef = useRef(null);

  // A cleanup, not a check after the reload: the new result isn't rendered yet when the reload resolves.
  // It runs while the block is still in the page, so it can tell whether focus is about to be lost.
  useLayoutEffect(() => {
    const block = blockRef.current;
    return () => {
      if (block.contains(document.activeElement)) onGone();
    };
  }, [onGone]);

  const add = async (assetId, quantity) => {
    // The pressed button vanishes or turns disabled, which would drop focus to <body>.
    headingRef.current.focus();
    setUsedList(accessories);
    try {
      await requirementsApi.create(eventId, { assetId, quantity });
    } catch (err) {
      toast.error(err.message || "Failed to add the accessory");
      setUsedList(null);
    }
    onAdded();
  };

  return (
    <div ref={blockRef} className={`mb-4 ${emptyNote}`}>
      <h3 ref={headingRef} tabIndex={-1} className={`font-semibold ${focusRing}`}>
        Also needed
      </h3>
      <ul className="mt-2 grid gap-2">
        {accessories.map(({ asset, quantity, neededFor }) => (
          <li key={asset.id} className="flex items-center justify-between gap-3">
            <div className="min-w-0 break-words">
              <p className="font-medium text-gray-900 dark:text-gray-100">
                {quantity} × {assetLabel(asset)}
              </p>
              <p className="text-xs text-gray-500 dark:text-neutral-400">
                for {neededFor.map(assetLabel).join(", ")}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => add(asset.id, quantity)}
              aria-label={`Add ${quantity} ${assetLabel(asset)}`}
              className={`shrink-0 ${secondaryButton}`}
            >
              Add
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
