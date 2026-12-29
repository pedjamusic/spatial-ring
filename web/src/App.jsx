import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { useEffect, useState } from "react";

import RequireAuth from "./components/RequireAuth";
import LoadingSpinner from "./components/LoadingSpinner";

import { DashboardLayout } from "./layouts/DashboardLayout";

import Login from "./pages/Login";
import Logout from "./pages/Logout";
import AdminHome from "./pages/AdminHome";
import GenericListPage from "./pages/GenericListPage";
import GenericFormPage from "./pages/GenericFormPage";
import EventViewPage from "./pages/EventViewPage";
import EventPullSheetPage from "./pages/EventPullSheetPage";
import EventChecklistPage from "./pages/EventChecklistPage";
import KitPage from "./pages/KitPage";

import { useCrudResources } from "./components/sidebar/useCrudResources";

import { AppToastRegion } from "./components/ui/Toast";
import { toast } from "./lib/toast";

// Resources whose records have their own page at /admin/<resource>/:id; the generic list links there.
// isForm: that page also creates (id "new") and edits, so the resource has no generic form routes.
const DETAIL_PAGES = {
  events: { element: <EventViewPage /> },
  kits: { element: <KitPage />, isForm: true },
};

export default function App() {
  const { resources, loading, error } = useCrudResources();
  const [uiConfigs, setUiConfigs] = useState({});
  const [configsLoaded, setConfigsLoaded] = useState(false);

  // Load default UI configs
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/meta/ui-configs.json");
        if (res.ok) {
          const configs = await res.json();
          setUiConfigs(configs);
        }
      } catch (err) {
        console.warn("Failed to load UI configs, using empty defaults:", err);
      } finally {
        setConfigsLoaded(true);
      }
    })();
  }, []);

  // Shown here, not in the hook: several components use the hook and each would show its own toast.
  useEffect(() => {
    if (error) toast.error("Couldn't load the app's sections. Reload the page to try again.");
  }, [error]);

  // Shared props builder for resource pages
  const propsFor = (r) => ({
    modelName: r.modelName,
    resourceName: r.resourceName,
    uiConfig: uiConfigs[r.modelName] || {},
    titles: { singular: r.singular || r.title, plural: r.title },
    hasDetailPage: Boolean(DETAIL_PAGES[r.resourceName]),
    detailPageIsForm: DETAIL_PAGES[r.resourceName]?.isForm,
  });

  const routesReady = !loading && configsLoaded;

  return (
    <>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/logout" element={<Logout />} />

          {/* Protected admin routes are below */}
          <Route
            path="/admin"
            element={
              <RequireAuth>
                <DashboardLayout />
              </RequireAuth>
            }
          >
            <Route index element={<AdminHome />} />
            {/* Until the resource routes exist, the catch-all below would redirect a reload or direct link to the dashboard. */}
            {!routesReady && <Route path="*" element={<LoadingSpinner />} />}
            {routesReady &&
              resources.map((r) => (
                <Route key={r.path} path={r.path}>
                  <Route
                    index
                    element={
                      <GenericListPage
                        {...propsFor(r)}
                        fixedListParams={r.resourceName === "events" ? { scope: "active" } : {}}
                        toolbarScopeAction={r.resourceName === "events"
                          ? { to: "/admin/events/archive", label: "Archived", countParams: { scope: "archived" } }
                          : null}
                      />
                    }
                  />
                  {r.resourceName === "events" && (
                    <Route
                      path="archive"
                      element={
                        <GenericListPage
                          {...propsFor(r)}
                          titles={{ singular: "Archived Event", plural: "Archived Events" }}
                          fixedListParams={{ scope: "archived" }}
                          hideCreateButton
                          hideMobileCreateButton
                          toolbarScopeAction={{ to: "/admin/events", label: "Active", countParams: { scope: "active" } }}
                        />
                      }
                    />
                  )}
                  {!DETAIL_PAGES[r.resourceName]?.isForm && (
                    <>
                      <Route path="new" element={<GenericFormPage {...propsFor(r)} />} />
                      <Route path=":id/edit" element={<GenericFormPage {...propsFor(r)} />} />
                    </>
                  )}
                  {DETAIL_PAGES[r.resourceName] && (
                    <Route path=":id" element={DETAIL_PAGES[r.resourceName].element} />
                  )}
                  {r.resourceName === "events" && (
                    <>
                      <Route path=":id/pull-sheet" element={<EventPullSheetPage />} />
                      <Route path=":id/checklist" element={<EventChecklistPage />} />
                    </>
                  )}
                </Route>
              ))}
          </Route>
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </BrowserRouter>
      <AppToastRegion />
    </>
  );
}
