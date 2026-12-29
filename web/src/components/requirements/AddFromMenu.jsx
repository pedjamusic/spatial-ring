import { useState } from "react";
import { Collection, Header, MenuSection, Text } from "react-aria-components";
import { resource } from "../../lib/api";
import { formatDate } from "../../lib/formatDateTime";
import { toast } from "../../lib/toast";
import LoadOnOpenMenu, { LoadOnOpenMenuItem } from "./LoadOnOpenMenu";
import { lineCount } from "./lineRules";
import { requirementsApi } from "./requirementsApi";

export default function AddFromMenu({ eventId, onAdded }) {
  const [adding, setAdding] = useState(false);

  const add = async (source, copy) => {
    setAdding(true);
    try {
      const { added } = await copy(eventId, source.id);
      toast.success(`Added ${lineCount(added)} from ${source.name}`);
      await onAdded();
    } catch (err) {
      toast.error(err.message || "Failed to add the lines");
    } finally {
      setAdding(false);
    }
  };

  const renderKit = (kit) => (
    <LoadOnOpenMenuItem
      id={kit.id}
      textValue={kit.name}
      onAction={() => add(kit, requirementsApi.addKit)}
    >
      <span className="min-w-0 break-words">{kit.name}</span>
    </LoadOnOpenMenuItem>
  );

  const renderEvent = (event) => {
    const date = event.startsAt ? formatDate(event.startsAt) : "No date";
    return (
      <LoadOnOpenMenuItem
        id={event.id}
        textValue={`${event.name}, ${date}`}
        onAction={() => add(event, requirementsApi.copyEvent)}
      >
        <span className="min-w-0 break-words">
          <Text slot="label" className="block">
            {event.name}
          </Text>
          <Text slot="description" className="block text-xs text-gray-500 dark:text-neutral-400">
            {date} · {lineCount(event.lines)}
          </Text>
        </span>
      </LoadOnOpenMenuItem>
    );
  };

  const renderers = { kits: renderKit, events: renderEvent };

  const load = async (signal) => {
    const [kits, events] = await Promise.all([
      resource("kits").listAll({}, { signal }),
      requirementsApi.copySources(eventId, { signal }),
    ]);
    return [
      { id: "kits", title: "Kits", items: kits },
      { id: "events", title: "Events", items: events.data },
    ].filter((group) => group.items.length > 0);
  };

  return (
    <LoadOnOpenMenu
      // No dots: they would wrap the button row onto a second line on a 375 px phone.
      buttonLabel={adding ? "Adding..." : "Add from"}
      menuLabel="Add from a kit or an event"
      searchLabel="Search kits and events"
      // Not isDisabled, which would drop keyboard focus. isPending blocks presses in a MenuTrigger too.
      isPending={adding}
      load={load}
      failureMessage="Failed to load kits and events"
      emptyText="No kits yet, and no other event has requirements."
    >
      {(group) => (
        <MenuSection id={group.id}>
          <Header className="px-3 pt-2 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-neutral-400">
            {group.title}
          </Header>
          <Collection items={group.items}>{renderers[group.id]}</Collection>
        </MenuSection>
      )}
    </LoadOnOpenMenu>
  );
}
