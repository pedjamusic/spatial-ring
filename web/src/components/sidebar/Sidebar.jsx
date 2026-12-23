import { useEffect, useRef } from "react";
import { FocusScope } from "react-aria";
import { useSidebar } from "./useSidebar";

export function Sidebar({ children, side = "left", className = "" }) {
  const { isMobile, isCollapsed, isOverlayOpen, closeOverlay } = useSidebar();
  const asideRef = useRef(null);

  // Close overlay on ESC key (mobile only)
  useEffect(() => {
    if (!isOverlayOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") closeOverlay();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOverlayOpen, closeOverlay]);

  // Without this the next Tab goes to the page behind the open menu,
  // and closing would drop focus because the closed menu is inert
  useEffect(() => {
    if (!isOverlayOpen) return;
    const opener = document.activeElement;
    asideRef.current.focus();
    return () => opener.focus({ preventScroll: true });
  }, [isOverlayOpen]);

  const sidebarClasses = [
    "sidebar",
    isMobile ? "sidebar-mobile" : "sidebar-inline",
    !isMobile && (isCollapsed ? "sidebar-collapsed" : "sidebar-expanded"),
    isOverlayOpen ? "sidebar-overlay-open" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      {isMobile && isOverlayOpen && (
        <div className="sidebar-backdrop" onClick={closeOverlay} />
      )}
      {/* Without contain, Tab after the last link goes to the page hidden behind the open menu.
          Around the aside, not inside it: focus starts on the aside, and Shift+Tab from there must wrap too */}
      <FocusScope contain={isOverlayOpen}>
        <aside
          ref={asideRef}
          tabIndex={isMobile ? -1 : undefined}
          className={sidebarClasses}
          aria-label="Main navigation"
          data-state={isCollapsed && !isOverlayOpen ? "collapsed" : "expanded"}
          data-side={side}
          // The closed phone menu is only zero pixels wide, so without this Tab still reaches its links
          inert={isMobile && !isOverlayOpen}
        >
          <div className="sidebar-inner">{children}</div>
        </aside>
      </FocusScope>
    </>
  );
}
