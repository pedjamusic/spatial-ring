import { useEffect, useRef } from "react";
import LoadingSpinner from "../LoadingSpinner";
import AddGearLineForm from "./AddGearLineForm";
import GearLine from "./GearLine";
import LoadError from "./LoadError";
import { kitLines } from "./kitLinesApi";
import { LOAD_STATUS, useLines } from "./useLines";
import { card, emptyNote, focusRing, sectionHeading } from "./styles";

// A new kit has no id and so no items. Answering that here keeps the add form mounted while the id arrives.
const listKitLines = async (kitId, options) => (kitId ? kitLines(kitId).list(undefined, options) : { data: [] });

export default function KitLines({ kitId, onCreateLine }) {
  const headingRef = useRef(null);
  const api = kitLines(kitId);
  const { result, status, reload, retry } = useLines(listKitLines, kitId, "Failed to load the items");
  const lines = result?.data ?? [];

  // The add form calls the onAdded it had when the button was pressed. For a new kit's first item that
  // one still has no id, so it goes through the ref to reload the kit that exists by then.
  const reloadRef = useRef(reload);
  useEffect(() => {
    reloadRef.current = reload;
  }, [reload]);

  const focusHeading = () => headingRef.current?.focus();

  return (
    <section className={card}>
      <h2 ref={headingRef} tabIndex={-1} className={`mb-4 ${sectionHeading} ${focusRing}`}>
        Items
      </h2>

      {status === LOAD_STATUS.LOADING && <LoadingSpinner label="Loading items..." />}

      {status === LOAD_STATUS.ERROR && <LoadError onRetry={retry}>Could not load the items.</LoadError>}

      {status === LOAD_STATUS.READY && (
        <>
          <AddGearLineForm onCreate={onCreateLine} submitLabel="Add to kit" onAdded={() => reloadRef.current()} />
          {lines.length === 0 ? (
            <div className={emptyNote}>This kit is empty. Add what it should always bring.</div>
          ) : (
            <ul className="grid gap-3">
              {lines.map((line) => (
                <GearLine
                  key={line.id}
                  line={line}
                  noun="kit item"
                  status={
                    <span className="text-sm tabular-nums text-gray-700 dark:text-neutral-200">
                      <span className="sr-only">Quantity: </span>
                      {line.quantity}
                    </span>
                  }
                  onUpdate={(body) => api.update(line.id, body)}
                  onRemove={() => api.remove(line.id)}
                  onChanged={reload}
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
