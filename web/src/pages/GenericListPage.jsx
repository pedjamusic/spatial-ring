import { useEffect, useState, useMemo, useCallback } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Button,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
} from "react-aria-components";
import { Check, Filter } from "../components/icons";
import ModelTable from "../components/ModelTable";
import ColumnSettings from "../components/ColumnSettings";
import SearchInput from "../components/SearchInput";
import Pagination from "../components/Pagination";
import { PageHeader } from "../components/layout/PageHeader";
import { H1 } from "../components/typography/H1";
import LoadingSpinner from "../components/LoadingSpinner";
import ViewToggle from "../components/calendar/ViewToggle";
import CalendarNavigation from "../components/calendar/CalendarNavigation";
import CalendarMonthView from "../components/calendar/CalendarMonthView";
import CalendarYearView from "../components/calendar/CalendarYearView";
import useCalendarEvents from "../components/calendar/useCalendarEvents";
import { resource } from "../lib/api";
import { toast } from "../lib/toast";

const EMPTY_CONFIG = {};
const STORAGE_KEY_PREFIX = "uiConfig_";
const deepMerge = (a = {}, b = {}) =>
  Object.fromEntries(
    Object.keys({ ...a, ...b }).map((k) => {
      const aVal = a[k];
      const bVal = b[k];
      if (
        aVal && bVal &&
        typeof aVal === "object" && typeof bVal === "object" &&
        !Array.isArray(aVal) && !Array.isArray(bVal)
      ) {
        return [k, { ...aVal, ...bVal }];
      }
      return [k, bVal !== undefined ? bVal : aVal];
    }),
  );

function getAssetAvailabilityFilterKey(asset) {
  const total = Number(asset?.quantity || 0);
  const available = Number(asset?.availableQuantity ?? total);
  if (available <= 0) return "unavailable";
  if (available >= total) return "available";
  return "partial";
}

const ASSET_AVAILABILITY_FILTERS = [
  { key: "all", label: "All" },
  { key: "available", label: "Available" },
  { key: "partial", label: "Partially in use" },
  { key: "unavailable", label: "Unavailable" },
];

export default function GenericListPage({
  modelName,
  resourceName,
  uiConfig: defaultUiConfig = EMPTY_CONFIG,
  titles = EMPTY_CONFIG,
  fixedListParams = EMPTY_CONFIG,
  hideCreateButton = false,
  hideMobileCreateButton = false,
  toolbarScopeAction = null,
  hasDetailPage = false,
  detailPageIsForm = false,
}) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const singular = titles.singular || modelName;
  const plural = titles.plural || `${modelName}s`;

  const [meta, setMeta] = useState(null);
  const [data, setData] = useState([]);
  const [requestState, setRequestState] = useState(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [requestError, setError] = useState("");
  const [scopeResult, setScopeResult] = useState(null);

  // Calendar config from _viewConfig
  const calendarConfig = defaultUiConfig?._viewConfig?.calendar;
  const calendarEnabled = calendarConfig?.enabled;
  const viewStorageKey = `calendarView_${modelName}`;

  // View state from URL → localStorage → config default → "table"
  const view = calendarEnabled
    ? searchParams.get("view")
      || localStorage.getItem(viewStorageKey)
      || calendarConfig.defaultView
      || "table"
    : "table";
  const isCalendarView = view === "month" || view === "year";

  // Calendar date from URL (defaults to current month)
  const now = new Date();
  const calYear = Number(searchParams.get("year")) || now.getFullYear();
  const calMonth = Number(searchParams.get("month"))
    ? Number(searchParams.get("month")) - 1 // URL is 1-based, JS is 0-based
    : now.getMonth();

  // Pagination state — synced with URL search params
  const page = Number(searchParams.get("page")) || 1;
  const limit = Number(searchParams.get("limit")) || 25;
  const search = searchParams.get("search") || "";
  const [totalPages, setTotalPages] = useState(0);
  const availabilityFilterParam = searchParams.get("availability");
  const availabilityFilter = modelName === "Asset"
    && ASSET_AVAILABILITY_FILTERS.some((f) => f.key === availabilityFilterParam)
    ? availabilityFilterParam
    : "all";

  // uiConfig state + localStorage
  const storageKey = `${STORAGE_KEY_PREFIX}${modelName}`;
  const configContext = JSON.stringify([storageKey, defaultUiConfig]);
  const readConfig = () => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || "{}");
      return deepMerge(defaultUiConfig, stored);
    } catch {
      return defaultUiConfig;
    }
  };
  const [configState, setConfigState] = useState(() => ({
    context: configContext,
    value: readConfig(),
  }));
  if (configState.context !== configContext) {
    setConfigState({ context: configContext, value: readConfig() });
  }
  const uiConfig = configState.value;

  const handleToggleColumnPref = (fieldName, updates) => {
    setConfigState((prevState) => {
      const prev = prevState.value;
      const next = { ...prev, [fieldName]: { ...(prev[fieldName] || {}), ...updates } };
      const currentStored = JSON.parse(localStorage.getItem(storageKey) || "{}");
      const nextStored = { ...currentStored, [fieldName]: { ...(currentStored[fieldName] || {}), ...updates } };
      localStorage.setItem(storageKey, JSON.stringify(nextStored));
      return { context: configContext, value: next };
    });
  };

  const handleResetPrefs = () => {
    localStorage.removeItem(storageKey);
    setConfigState({ context: configContext, value: defaultUiConfig });
  };

  const api = useMemo(() => resource(resourceName), [resourceName]);

  // Calendar events hook (only fetches when in calendar view)
  const { dayMap, loading: calLoading } = useCalendarEvents({
    resourceName,
    dateStartField: calendarConfig?.dateStartField || "startsAt",
    dateEndField: calendarConfig?.dateEndField || "endsAt",
    view: isCalendarView ? view : null,
    year: calYear,
    month: calMonth,
  });

  // Serialize query values so fresh prop objects do not restart requests.
  const requestContext = JSON.stringify({ modelName, resourceName, page, limit,
    search, isCalendarView, fixedListParams, refreshVersion });
  if (requestState?.context !== requestContext) {
    setRequestState({ context: requestContext, complete: false });
  }
  const loading = requestState?.context !== requestContext || !requestState.complete;
  const error = loading ? "" : requestError;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const context = JSON.parse(requestContext);
    (async () => {
      try {
        const metaResponse = await fetch(`/api/meta/models/${context.modelName}`, { signal });
        if (!metaResponse.ok) throw new Error(`Meta fetch failed: ${metaResponse.status}`);
        const metaData = await metaResponse.json();
        if (signal.aborted) return;
        setMeta(metaData);
        const res = context.isCalendarView ? null : await api.list({
          ...context.fixedListParams,
          page: context.page,
          limit: context.limit,
          search: context.search || undefined,
        }, { signal });
        if (signal.aborted) return;
        if (res) {
          setData(res.data || []);
          setTotalPages(res.meta?.totalPages || 0);
        }
        setError("");
      } catch (err) {
        if (signal.aborted || err.name === "AbortError") return;
        setError(err.message);
      } finally {
        if (!signal.aborted) setRequestState({ context: requestContext, complete: true });
      }
    })();
    return () => controller.abort();
  }, [api, requestContext]);

  const scopeContext = toolbarScopeAction?.countParams
    ? JSON.stringify({ resourceName, params: toolbarScopeAction.countParams })
    : null;
  const scopeCount = scopeContext && scopeResult?.context === scopeContext
    ? scopeResult.count : null;
  useEffect(() => {
    if (!scopeContext) return;
    const controller = new AbortController();
    const { signal } = controller;
    const { params } = JSON.parse(scopeContext);
    (async () => {
      try {
        const res = await api.list({ ...params, page: 1, limit: 1 }, { signal });
        if (!signal.aborted) {
          setScopeResult({ context: scopeContext, count: res.meta?.total ?? null });
        }
      } catch {
        if (!signal.aborted) setScopeResult({ context: scopeContext, count: null });
      }
    })();
    return () => controller.abort();
  }, [api, scopeContext]);

  // View switching — persist to localStorage
  const handleViewChange = useCallback((newView) => {
    const now = new Date();
    localStorage.setItem(viewStorageKey, newView);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("view", newView);
      // When switching to calendar, set year/month if not present
      if (newView === "month" || newView === "year") {
        if (!next.has("year")) next.set("year", String(now.getFullYear()));
        if (newView === "month" && !next.has("month")) {
          next.set("month", String(now.getMonth() + 1));
        }
        // Remove table-only params
        next.delete("page");
        next.delete("limit");
        next.delete("search");
      } else {
        // Switching to table — remove calendar params
        next.delete("year");
        next.delete("month");
      }
      return next;
    });
  }, [setSearchParams, viewStorageKey]);

  const handleCalendarNavigate = useCallback((newYear, newMonth) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("year", String(newYear));
      next.set("month", String(newMonth + 1)); // URL is 1-based
      return next;
    });
  }, [setSearchParams]);

  const handleMonthClick = useCallback((monthIndex) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("view", "month");
      next.set("month", String(monthIndex + 1));
      return next;
    });
  }, [setSearchParams]);

  // Reset to page 1 when search changes
  const handleSearchChange = useCallback((val) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (val) next.set("search", val); else next.delete("search");
      next.set("page", "1");
      return next;
    });
  }, [setSearchParams]);

  const handleLimitChange = useCallback((val) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("limit", String(val));
      next.set("page", "1");
      return next;
    });
  }, [setSearchParams]);

  const handleAvailabilityFilterChange = useCallback((nextFilter) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (!nextFilter || nextFilter === "all") next.delete("availability");
      else next.set("availability", nextFilter);
      next.set("page", "1");
      return next;
    });
  }, [setSearchParams]);

  const handleDelete = async (id) => {
    if (!confirm("Are you sure you want to delete this item?")) return;
    try {
      await api.remove(id);
      toast.info(`${singular} deleted.`);
      setRefreshVersion((version) => version + 1);
    } catch (err) {
      setError(err.message);
      toast.error(`Failed to delete ${singular}: ${err.message}`);
    }
  };

  if (loading && !meta) return <LoadingSpinner />;
  if (!meta) return <div>Model not found</div>;

  const labelField = calendarConfig?.labelField || "name";
  const dateStartField = calendarConfig?.dateStartField || "startsAt";
  const tableData = modelName === "Asset" && availabilityFilter !== "all"
    ? data.filter((asset) => getAssetAvailabilityFilterKey(asset) === availabilityFilter)
    : data;

  return (
    <div className="grid gap-y-4">
      <PageHeader />

      {error && (
        <div className="border border-red-300 bg-red-200 p-4 text-red-600">
          {error}
        </div>
      )}

      {/* Title + ViewToggle + Create button */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <H1>{plural}</H1>
          {calendarEnabled && (
            <ViewToggle value={view} onChange={handleViewChange} />
          )}
        </div>
        <Link
          to="new"
          className={`shadow-glow shadow-blue-600/50 focus:outline-hidden hidden items-center gap-x-2 rounded-xl border border-blue-600 bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 focus:bg-blue-800 sm:inline-flex ${hideCreateButton ? "sm:hidden" : ""}`}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>
          Create {singular}
        </Link>
      </div>

      {/* Mobile fixed bottom Create button */}
      <div className="fixed bottom-4 left-0 right-0 z-30 flex justify-center sm:hidden">
        <Link
          to="new"
          className={`shadow-glow shadow-blue-600/50 focus:outline-hidden inline-flex items-center gap-x-2 rounded-full border border-blue-600 bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-500 focus:bg-blue-800 ${hideCreateButton || hideMobileCreateButton ? "hidden" : ""}`}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>
          Create {singular}
        </Link>
      </div>

      {/* Card */}
      <div className="not-dark:shadow overflow-hidden rounded-xl border border-gray-300 bg-white dark:border-neutral-700/50 dark:bg-neutral-800/50">
        {isCalendarView ? (
          <>
            <CalendarNavigation
              view={view}
              year={calYear}
              month={calMonth}
              onNavigate={handleCalendarNavigate}
            />
            {calLoading ? (
              <div className="flex justify-center py-12">
                <LoadingSpinner />
              </div>
            ) : view === "month" ? (
              <CalendarMonthView
                year={calYear}
                month={calMonth}
                dayMap={dayMap}
                labelField={labelField}
                dateStartField={dateStartField}
              />
            ) : (
              <CalendarYearView
                year={calYear}
                dayMap={dayMap}
                labelField={labelField}
                dateStartField={dateStartField}
                onMonthClick={handleMonthClick}
              />
            )}
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-300 px-6 py-4 dark:border-neutral-700/50">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <div className="min-w-0 flex-1">
                  <SearchInput
                    value={search}
                    onChange={handleSearchChange}
                    placeholder={`Search ${plural.toLowerCase()}...`}
                  />
                </div>
                {toolbarScopeAction && (
                  <Link
                    to={toolbarScopeAction.to}
                    className="hidden cursor-pointer items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50 focus:outline-none sm:inline-flex dark:border-neutral-700 dark:bg-neutral-800/50 dark:hover:bg-neutral-800"
                  >
                    <span>{toolbarScopeAction.label}</span>
                    {typeof scopeCount === "number" && (
                      <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-gray-200 px-1.5 py-0.5 text-xs font-semibold text-gray-700 dark:bg-neutral-700 dark:text-neutral-200">
                        {scopeCount}
                      </span>
                    )}
                  </Link>
                )}
              </div>
              <div className="flex w-full items-center justify-center gap-2 sm:w-auto sm:justify-start">
                {toolbarScopeAction && (
                  <Link
                    to={toolbarScopeAction.to}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50 focus:outline-none sm:hidden dark:border-neutral-700 dark:bg-neutral-800/50 dark:hover:bg-neutral-800"
                  >
                    <span>{toolbarScopeAction.label}</span>
                    {typeof scopeCount === "number" && (
                      <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-gray-200 px-1.5 py-0.5 text-xs font-semibold text-gray-700 dark:bg-neutral-700 dark:text-neutral-200">
                        {scopeCount}
                      </span>
                    )}
                  </Link>
                )}
                {modelName === "Asset" && (
                  <MenuTrigger>
                    <Button className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800/50 dark:hover:bg-neutral-800">
                      <Filter size={16} strokeWidth={1.8} aria-hidden="true" />
                      <span>
                        Availability:{" "}
                        {ASSET_AVAILABILITY_FILTERS.find((f) => f.key === availabilityFilter)?.label || "All"}
                      </span>
                    </Button>
                    <Popover
                      placement="bottom end"
                      className="flex min-w-[250px] flex-col overflow-hidden rounded-xl border border-gray-200 bg-gray-50/50 shadow-xl backdrop-blur-sm dark:border-neutral-700 dark:bg-neutral-800/50"
                    >
                      <Menu
                        selectionMode="single"
                        selectedKeys={new Set([availabilityFilter])}
                        onAction={(key) => handleAvailabilityFilterChange(String(key))}
                        className="min-h-0 flex-1 overflow-auto p-2"
                      >
                        {ASSET_AVAILABILITY_FILTERS.map((filter) => (
                          <MenuItem
                            key={filter.key}
                            id={filter.key}
                            textValue={filter.label}
                            className="flex cursor-pointer items-center justify-between gap-2 rounded px-3 py-2 text-sm text-gray-700 outline-none data-[focused]:bg-gray-300/50 dark:text-gray-200 dark:data-[focused]:bg-neutral-600/25"
                          >
                            {({ isSelected }) => (
                              <>
                                <span>{filter.label}</span>
                                {isSelected && (
                                  <Check size={14} strokeWidth={2} aria-hidden="true" />
                                )}
                              </>
                            )}
                          </MenuItem>
                        ))}
                      </Menu>
                    </Popover>
                  </MenuTrigger>
                )}
                <ColumnSettings
                  meta={meta}
                  config={uiConfig}
                  onToggle={handleToggleColumnPref}
                  onReset={handleResetPrefs}
                />
              </div>
            </div>
            <ModelTable
              meta={meta}
              data={tableData}
              onEdit={(row) => navigate(detailPageIsForm ? row.id : `${row.id}/edit`)}
              onDelete={handleDelete}
              uiConfig={uiConfig}
              modelName={modelName}
              getCellLink={(row, field) => (
                hasDetailPage && field.name === "name"
                  ? `/admin/${resourceName}/${row.id}`
                  : null
              )}
            />
          </>
        )}
      </div>

      {/* Pagination — table view only */}
      {!isCalendarView && (
        <Pagination
          page={page}
          totalPages={totalPages}
          limit={limit}
          onPageChange={(val) => setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.set("page", String(val));
            return next;
          })}
          onLimitChange={handleLimitChange}
        />
      )}
    </div>
  );
}
