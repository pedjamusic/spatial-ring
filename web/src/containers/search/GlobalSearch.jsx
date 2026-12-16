import { useEffect, useMemo, useState } from "react";
import { GlobalSearch } from "@/components/search/GlobalSearch";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { resource } from "@/lib/api";
import { toast } from "@/lib/toast";

const MIN_SEARCH_LENGTH = 3;
const RESULTS_PER_CATEGORY = 5;
const SEARCH_DEBOUNCE_MS = 400;

const toResults = ([assets, categories, warehouses, events, locations]) => [
  ...assets.map((a) => ({
    id: `asset-${a.id}`,
    label: a.name || `Asset #${a.id}`,
    model: "Asset",
    href: `/admin/assets/${a.id}/edit`,
  })),
  ...categories.map((c) => ({
    id: `category-${c.id}`,
    label: c.name || `Category #${c.id}`,
    model: "Category",
    href: `/admin/assetCategories/${c.id}/edit`,
  })),
  ...warehouses.map((w) => ({
    id: `warehouse-${w.id}`,
    label: w.name || `Warehouse #${w.id}`,
    model: "Warehouse",
    href: `/admin/warehouses/${w.id}/edit`,
  })),
  ...events.map((e) => ({
    id: `event-${e.id}`,
    label: e.name || `Event #${e.id}`,
    model: "Event",
    href: `/admin/events/${e.id}`,
  })),
  ...locations.map((l) => ({
    id: `location-${l.id}`,
    label: l.name || `Location #${l.id}`,
    model: "Location",
    href: `/admin/eventLocations/${l.id}/edit`,
  })),
];

export function GlobalSearchContainer() {
  const [query, setQuery] = useState("");
  // The API treats a blank `search` as "no filter", so only trimmed terms are sent.
  const term = query.trim();
  const debouncedTerm = useDebouncedValue(term, SEARCH_DEBOUNCE_MS);

  // Results are stored with the term they belong to, so an older answer is never
  // shown under a newer query.
  const [found, setFound] = useState({ term: "", results: [] });

  useEffect(() => {
    if (debouncedTerm.length < MIN_SEARCH_LENGTH) return;

    const controller = new AbortController();
    const { signal } = controller;
    const params = { search: debouncedTerm, limit: RESULTS_PER_CATEGORY };

    Promise.all(
      [
        "assets",
        "assetCategories",
        "warehouses",
        "events",
        "eventLocations",
      ].map((name) => resource(name).list(params, { signal })),
    )
      .then((responses) => {
        if (signal.aborted) return;
        setFound({
          term: debouncedTerm,
          results: toResults(responses.map((res) => res.data || [])),
        });
      })
      .catch((error) => {
        if (signal.aborted) return;
        console.error("Failed to fetch search data", error);
        toast.error("Failed to load search data");
        // Empty results for this term, so "Loading..." ends.
        setFound({ term: debouncedTerm, results: [] });
      });

    return () => controller.abort();
  }, [debouncedTerm]);

  const longEnough = term.length >= MIN_SEARCH_LENGTH;
  const current = found.term === term;
  // Also true during the debounce pause, when no request has started yet.
  const loading = longEnough && !current;

  const grouped = useMemo(
    () => Object.groupBy(longEnough && current ? found.results : [], (item) => item.model),
    [longEnough, current, found.results],
  );

  return (
    <GlobalSearch
      query={query}
      onQueryChange={setQuery}
      grouped={grouped}
      loading={loading}
      minSearchLength={MIN_SEARCH_LENGTH}
    />
  );
}
