import { useState } from "react";
import { resource } from "../../lib/api";
import { toast } from "../../lib/toast";
import LoadOnOpenMenu, { LoadOnOpenMenuItem } from "./LoadOnOpenMenu";
import { requirementsApi } from "./requirementsApi";

const loadKits = (signal) => resource("kits").listAll({}, { signal });

export default function AddKitMenu({ eventId, onAdded }) {
  const [adding, setAdding] = useState(false);

  const handlePick = async (kit) => {
    setAdding(true);
    try {
      const { added } = await requirementsApi.addKit(eventId, kit.id);
      toast.success(`Added ${added} ${added === 1 ? "line" : "lines"} from ${kit.name}`);
      await onAdded();
    } catch (err) {
      toast.error(err.message || "Failed to add the kit");
    } finally {
      setAdding(false);
    }
  };

  return (
    <LoadOnOpenMenu
      buttonLabel={adding ? "Adding..." : "Add kit"}
      menuLabel="Add a kit to this event"
      // Not isDisabled, which would drop keyboard focus. isPending blocks presses in a MenuTrigger too.
      isPending={adding}
      load={loadKits}
      failureMessage="Failed to load kits"
      emptyText="No kits yet. Create one on the Kits page."
      onPick={handlePick}
    >
      {(kit) => (
        <LoadOnOpenMenuItem id={kit.id} textValue={kit.name}>
          <span className="min-w-0 break-words">{kit.name}</span>
        </LoadOnOpenMenuItem>
      )}
    </LoadOnOpenMenu>
  );
}
