import { useEffect } from "react";
import { Outlet, useLocation, useMatch } from "react-router-dom";
import { SidebarProvider } from "../components/sidebar/SidebarProvider";
import { AppSidebar } from "../components/sidebar/AppSidebar";
import UnsentNotice from "../components/requirements/UnsentNotice";
import { watchAll } from "../components/requirements/checklistQueue";

export function DashboardLayout() {
  const { pathname } = useLocation();
  const onChecklist = useMatch("/admin/events/:id/checklist");
  // Ticks left from a checklist are sent from whatever page is open.
  useEffect(() => watchAll(), []);

  return (
    <SidebarProvider>
      <div className="dashboard-layout flex print:block">
        <AppSidebar />
        <main className="dashboard-main w-full min-w-0 flex-1 py-4 print:p-0">
          <div className="dashboard-content px-4 lg:px-6 print:p-0">
            {/* The key: a notice with nothing left to say goes away with the page. The checklist has its own lines. */}
            {!onChecklist && <UnsentNotice key={pathname} />}
            <Outlet />
          </div>
        </main>
      </div>
    </SidebarProvider>
  );
}
