import React, { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTooltipTrigger } from "react-aria";
import { useTooltipTriggerState } from "react-stately";
import { useSidebar } from "./useSidebar";

export function TooltipWrapper({ children, content, delay = 700 }) {
  const { shouldHideLabels } = useSidebar();
  const state = useTooltipTriggerState({ delay });
  const ref = useRef(null);
  const [tooltipPosition, setTooltipPosition] = useState({ top: 0, left: 0 });

  const { triggerProps, tooltipProps } = useTooltipTrigger(
    { delay },
    state,
    ref,
  );

  // Only show tooltips when labels are hidden (collapsed state)
  const shouldShowTooltip = shouldHideLabels && state.isOpen;

  // Update tooltip position when it opens
  React.useEffect(() => {
    if (state.isOpen && ref.current) {
      const rect = ref.current.getBoundingClientRect();
      setTooltipPosition({ top: rect.top, left: rect.right + 8 });
    }
  }, [state.isOpen]);

  return (
    <div className="relative">
      {/* The library ignores focus from children, and only the link inside is focusable. */}
      <div
        ref={ref}
        {...triggerProps}
        onFocus={(e) => {
          if (e.target.matches(":focus-visible")) state.open(true);
        }}
        onBlur={() => state.close(true)}
        className="w-full"
      >
        {children}
      </div>
      {/* In body: the sticky menu is its own layer, so a tooltip inside it is
          painted over by the page's positioned boxes whatever its z-index */}
      {shouldShowTooltip &&
        createPortal(
          <div
            {...tooltipProps}
            className="fixed z-50 rounded-xl bg-gray-900/75 px-3 py-2 text-sm font-medium whitespace-nowrap text-white backdrop-blur-sm not-dark:shadow-lg dark:bg-gray-700/50"
            style={{
              top: `${tooltipPosition.top}px`,
              left: `${tooltipPosition.left}px`,
            }}
          >
            {content}
            <div className="absolute top-1/2 right-full -translate-y-1/2 border-4 border-transparent border-r-gray-900/75 dark:border-r-gray-700/50" />
          </div>,
          document.body,
        )}
    </div>
  );
}
