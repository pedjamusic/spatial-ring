import { Button } from "react-aria-components";
import { Menu } from "../icons";
import { useSidebar } from "./useSidebar";

export function BurgerMenu({ className = "" }) {
  const { toggleSidebar, isOverlayOpen, isCollapsed, isMobile } = useSidebar();

  const label = isMobile
    ? isOverlayOpen
      ? "Close navigation menu"
      : "Open navigation menu"
    : isCollapsed
      ? "Expand sidebar"
      : "Collapse sidebar";

  // Safari doesn't focus a tapped button, so the sidebar would have no opener to return focus to
  const handlePress = (e) => {
    e.target.focus();
    toggleSidebar();
  };

  return (
    <Button
      onPress={handlePress}
      className={`ml-0.5 flex h-10 w-10 items-center justify-center rounded-xl hover:cursor-pointer hover:bg-gray-200 dark:hover:bg-neutral-700/50 ${className}`}
      aria-label={label}
    >
      <Menu size={24} strokeWidth={4} />
    </Button>
  );
}
