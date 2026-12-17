// web/src/components/sidebar/SidebarProvider.jsx
import { useState, useEffect, useCallback } from "react";
import { SidebarContext } from "./SidebarContext";

const BREAKPOINT_MOBILE = 768;
const BREAKPOINT_LARGE = 1280;

function getViewport() {
  const width = window.innerWidth;
  if (width < BREAKPOINT_MOBILE) return "mobile";
  if (width < BREAKPOINT_LARGE) return "medium";
  return "large";
}

export function SidebarProvider({ children }) {
  // Read before the first paint: starting as "large" made the open menu flash on phones.
  const [viewport, setViewport] = useState(getViewport); // "mobile" | "medium" | "large"
  const [isExpanded, setIsExpanded] = useState(viewport === "large"); // non-mobile: expanded vs collapsed (4rem)
  const [isOverlayOpen, setIsOverlayOpen] = useState(false); // mobile: overlay open

  useEffect(() => {
    const checkScreenSize = () => {
      const newViewport = getViewport();
      setViewport((prev) => {
        if (prev !== newViewport) {
          setIsOverlayOpen(false);
          // Large: expanded by default, medium: collapsed by default
          setIsExpanded(newViewport === "large");
        }
        return newViewport;
      });
    };

    checkScreenSize();
    window.addEventListener("resize", checkScreenSize);
    return () => window.removeEventListener("resize", checkScreenSize);
  }, []);

  const toggleSidebar = useCallback(() => {
    if (viewport === "mobile") {
      setIsOverlayOpen((prev) => !prev);
    } else {
      // Medium and large: toggle expanded/collapsed (4rem strip stays)
      setIsExpanded((prev) => !prev);
    }
  }, [viewport]);

  const closeOverlay = useCallback(() => {
    setIsOverlayOpen(false);
  }, []);

  const isMobile = viewport === "mobile";
  // Non-mobile: collapsed means 4rem icon strip. Mobile: always collapsed (hidden).
  const isCollapsed = isMobile ? true : !isExpanded;
  // Mobile: never hide labels — overlay uses width:0 + overflow:hidden to clip
  const shouldHideLabels = isMobile ? false : isCollapsed;

  return (
    <SidebarContext.Provider
      value={{
        isMobile,
        viewport,
        isCollapsed,
        isExpanded,
        isOverlayOpen,
        shouldHideLabels,
        toggleSidebar,
        closeOverlay,
        state: shouldHideLabels ? "collapsed" : "expanded",
      }}
    >
      {children}
    </SidebarContext.Provider>
  );
}
