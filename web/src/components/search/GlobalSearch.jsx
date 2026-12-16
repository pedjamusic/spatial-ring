import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Autocomplete,
  Button,
  Header,
  Input,
  ListBox,
  ListBoxItem,
  ListBoxSection,
  TextField,
} from "react-aria-components";
import { focusRing } from "@/components/requirements/styles";

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);

export function GlobalSearch({
  query,
  onQueryChange,
  grouped,
  loading = false,
  minSearchLength = 3,
}) {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  const hasResults = Object.values(grouped).some((arr) => arr.length > 0);
  const showHint = query.length > 0 && query.length < minSearchLength;
  const showResults = isOpen && query.length >= minSearchLength;
  const showList = showResults && !loading && hasResults;
  const resultCount = Object.values(grouped).reduce(
    (sum, arr) => sum + arr.length,
    0,
  );

  // Announced to screen readers; the list itself is not a live region.
  let statusMessage = "";
  if (showResults) {
    if (loading) statusMessage = "Loading results";
    else if (!hasResults) statusMessage = "No results found";
    else
      statusMessage = resultCount === 1 ? "1 result" : `${resultCount} results`;
  }

  // Handle outside click to close
  useEffect(() => {
    function handleClickOutside(event) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Global Cmd/Ctrl+K shortcut
  useEffect(() => {
    function handleGlobalKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    }
    // Capture: react-aria fields stop keydown propagation, so without capture
    // the browser's own Ctrl+K would win while the box is focused.
    document.addEventListener("keydown", handleGlobalKeyDown, true);
    return () =>
      document.removeEventListener("keydown", handleGlobalKeyDown, true);
  }, []);

  const handleFocus = () => {
    setIsFocused(true);
    if (query.length >= minSearchLength) setIsOpen(true);
  };

  const handleChange = (value) => {
    onQueryChange(value);
    setIsOpen(true);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      setIsOpen(false);
      inputRef.current?.blur();
    }
  };

  const handleResultClick = (href) => {
    // 1. Close the UI immediately
    setIsOpen(false);

    // 2. Schedule navigation for the next tick.
    // This allows the UI to settle and prevents the "concurrent rendering" crash
    // caused by unmounting components while events are still bubbling.
    setTimeout(() => {
      onQueryChange(""); // Clear the query
      navigate(href); // Perform the navigation
    }, 10);
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full max-w-3xl"
      onBlur={(e) => {
        // A null relatedTarget means focus is going nowhere (e.g. tapping a
        // result); closing then would remove the list before the tap lands.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) {
          setIsOpen(false);
        }
      }}
    >
      {/* disableAutoFocusFirst: results arrive late, so auto-highlighting the
          first one could make Enter open an unintended record. */}
      <Autocomplete
        inputValue={query}
        onInputChange={handleChange}
        disableAutoFocusFirst
      >
        {/* z-50 lifts the box above the results backdrop so × and the text stay clickable.
            Only while results are open: otherwise it would show through the open mobile menu. */}
        <div className={`relative ${showResults ? "z-50" : ""}`}>
          {/* TextField, not SearchField: SearchField's Escape would clear the text. */}
          <TextField aria-label="Global search">
            <Input
              ref={inputRef}
              role="combobox"
              aria-haspopup="listbox"
              aria-expanded={showList}
              onFocus={handleFocus}
              onBlur={(e) => {
                // Autocomplete fires synthetic blurs when the highlight moves to a
                // result; only a real blur should hide the ESC badge.
                if (e.isTrusted) setIsFocused(false);
              }}
              onKeyDown={handleKeyDown}
              className="w-full rounded-xl border border-gray-300 bg-white py-2 pe-8 ps-10 text-base text-gray-900 ring-0 outline-1 -outline-offset-1 outline-gray-300 not-dark:shadow-sm placeholder:text-gray-400 hover:border-gray-400 hover:outline-gray-400 focus:border-blue-600 focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm dark:border-neutral-700/50 dark:bg-neutral-800/50 dark:text-white dark:outline-neutral-700/50 dark:hover:border-neutral-600 dark:hover:outline-neutral-600 dark:focus:border-blue-600 dark:focus:outline-blue-600"
              placeholder="Search…"
            />
          </TextField>
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center ps-3 text-gray-400">
            <svg
              className="h-4 w-4"
              viewBox="0 0 20 20"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                fillRule="evenodd"
                d="M12.9 14.32a8 8 0 111.414-1.414l4.387 4.387-1.414 1.414-4.387-4.387zM14 8a6 6 0 11-12 0 6 6 0 0112 0z"
                clipRule="evenodd"
              />
            </svg>
          </span>
          {query && (
            <Button
              aria-label="Clear search"
              onKeyDown={handleKeyDown}
              onPress={() => {
                // Focus first: the focus handler reopens results using the old
                // query, so the clear and close must come after it.
                inputRef.current?.focus();
                onQueryChange("");
                setIsOpen(false);
              }}
              className={`absolute inset-y-0 right-0 my-auto me-2 flex size-6 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 ${focusRing}`}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </Button>
          )}
          {isFocused ? (
            <kbd className={`pointer-events-none absolute inset-y-0 right-0 my-auto ${query ? "me-9" : "me-2"} hidden h-5 items-center rounded border border-gray-300 bg-gray-100 px-1.5 font-sans text-xs text-gray-400 pointer-fine:flex`}>
              ESC
            </kbd>
          ) : !query && (
            <kbd className="pointer-events-none absolute inset-y-0 right-0 my-auto me-2 hidden h-5 items-center rounded border border-gray-300 bg-gray-100 px-1.5 font-sans text-xs text-gray-400 pointer-fine:sm:flex">
              {isMac ? "⌘" : "Ctrl"} K
            </kbd>
          )}
        </div>

        {/* Backdrop + Results Dropdown */}
        {showResults && (
          <div
            className="fixed inset-0 z-40 bg-black/30"
            onMouseDown={() => setIsOpen(false)}
          />
        )}
        {/* Kept mounted but hidden when closed: Autocomplete remembers the
            highlighted option's id, so remounting the list could let Enter open
            an option that is not visibly highlighted. */}
        {query.length >= minSearchLength && (
          <div
            hidden={!isOpen}
            className="fixed inset-x-4 z-50 mt-1 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg sm:absolute sm:inset-x-auto sm:w-full"
          >
            {loading ? (
              <div className="p-4 text-center text-sm text-gray-500">
                Loading...
              </div>
            ) : hasResults ? (
              <div tabIndex={-1} className="max-h-96 overflow-y-auto outline-none">
                {/* Browsers make scroll areas Tab stops, which would send focus back
                    to the box and trap Tab. Not tabIndex on the ListBox: that turns off
                    Autocomplete's virtual focus. */}
                <ListBox aria-label="Search results">
                  {Object.entries(grouped).map(([groupName, items]) =>
                    items.length > 0 ? (
                      <ListBoxSection key={groupName} className="py-2">
                        <Header className="px-3 py-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
                          {groupName}
                        </Header>
                        {items.map((item) => (
                          <ListBoxItem
                            key={item.id}
                            id={item.id}
                            textValue={item.label}
                            onAction={() => handleResultClick(item.href)}
                            className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 outline-blue-600 hover:bg-gray-100 data-[focused]:bg-gray-100 data-[focused]:outline-2 data-[focused]:-outline-offset-2"
                          >
                            <span className="text-sm text-gray-900">
                              {item.label}
                            </span>
                            <span className="rounded bg-gray-200 px-2 py-0.5 text-xs font-medium uppercase text-gray-600">
                              {item.model}
                            </span>
                          </ListBoxItem>
                        ))}
                      </ListBoxSection>
                    ) : null,
                  )}
                </ListBox>
              </div>
            ) : (
              <div className="p-4 text-center text-sm text-gray-500">
                No results found for "{query}"
              </div>
            )}
          </div>
        )}
      </Autocomplete>

      <div role="status" className="sr-only">
        {statusMessage}
      </div>

      {/* Hint */}
      {showHint && (
        <div className="mt-2 text-xs text-gray-500">
          Type at least {minSearchLength} characters to search
        </div>
      )}
    </div>
  );
}
