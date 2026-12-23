// web/src/components/sidebar/SidebarMenuButton.jsx
import { Link, useLocation } from "react-router-dom";
import { useFocusRing } from "react-aria";

import { useSidebar } from "./useSidebar";
import { TooltipWrapper } from "./TooltipWrapper";

export function SidebarMenuButton({
  to,
  icon: Icon,
  children,
  isActive,
  className = "",
}) {
  const location = useLocation();
  const active = isActive ?? location.pathname.startsWith(to);
  const { isFocusVisible, focusProps } = useFocusRing();
  const { shouldHideLabels, isMobile, isOverlayOpen, closeOverlay } =
    useSidebar();

  const shouldCollapse = shouldHideLabels;

  // Close overlay on nav click (mobile only)
  const handleClick = isMobile && isOverlayOpen ? closeOverlay : undefined;

  const buttonContent = (
    <Link
      to={to}
      className={`sidebar-menu-button inline-flex items-center gap-2 rounded-xl px-2 py-1 text-gray-700 hover:bg-gray-200 dark:text-gray-100/75 dark:hover:bg-neutral-700/50 ${active ? "sidebar-menu-button-active" : ""} ${isFocusVisible ? "focus-visible" : ""} ${shouldCollapse ? "w-full justify-center" : ""} ${className} `}
      aria-current={active ? "page" : undefined}
      onClick={handleClick}
      {...focusProps}
    >
      {Icon && (
        <Icon
          className="sidebar-icon"
          aria-hidden="true"
          // size={!shouldCollapse ? 16 : 24}
          size={24}
          // strokeWidth={!shouldCollapse ? 1 : 1.5}
          strokeWidth={1.5}
        />
      )}
      {/* Collapsed, the icon is aria-hidden, so this text is the link's only name. */}
      <span className={shouldCollapse ? "sr-only" : "sidebar-label"}>
        {children}
      </span>
    </Link>
  );

  // Wrap with tooltip only when collapsed
  if (shouldCollapse) {
    return <TooltipWrapper content={children}>{buttonContent}</TooltipWrapper>;
  }

  return buttonContent;
}
