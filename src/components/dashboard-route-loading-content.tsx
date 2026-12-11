"use client";

import { usePathname } from "next/navigation";
import { DashboardLoadingContent, DashboardOverviewSkeleton } from "@/components/dashboard-loading-content";
import { DashboardRouteSkeleton } from "@/components/dashboard-route-skeleton";

export function DashboardRouteLoadingContent() {
  const pathname = usePathname() ?? "";
  const segments = pathname.split("/").filter(Boolean);

  if (pathname === "/dashboard" || pathname === "/dashboard/") {
    return <DashboardOverviewSkeleton />;
  }

  if (pathname === "/dashboard/events/new") {
    return <DashboardRouteSkeleton route="create-event" />;
  }

  if (segments[0] === "dashboard" && segments[1] === "events" && segments[2]) {
    if (segments.length === 4 && segments[3] === "edit") {
      return <DashboardRouteSkeleton route="edit-event" />;
    }
    if (segments.length === 5 && segments[3] === "guestlist" && segments[4] === "add") {
      return <DashboardRouteSkeleton route="add-guest" />;
    }
  }

  if (
    segments.length === 3 &&
    segments[0] === "dashboard" &&
    segments[1] === "events" &&
    segments[2] !== "new"
  ) {
    return <DashboardRouteSkeleton route="event-detail" />;
  }

  switch (pathname) {
    case "/dashboard/events":
      return <DashboardRouteSkeleton route="events" />;
    case "/dashboard/attendees":
      return <DashboardRouteSkeleton route="attendees" />;
    case "/dashboard/tickets":
      return <DashboardRouteSkeleton route="tickets" />;
    case "/dashboard/check-in":
      return <DashboardRouteSkeleton route="check-in" />;
    case "/dashboard/reports":
      return <DashboardRouteSkeleton route="reports" />;
    case "/dashboard/billing":
      return <DashboardRouteSkeleton route="billing" />;
    case "/dashboard/settings":
      return <DashboardRouteSkeleton route="settings" />;
    case "/dashboard/files":
      return <DashboardRouteSkeleton route="files" />;
    case "/dashboard/admin/plans":
      return <DashboardRouteSkeleton route="plans" />;
    default:
      return <DashboardLoadingContent />;
  }
}

export function DashboardShellLoadingContent() {
  return (
    <div aria-busy="true" className="app-shell">
      <aside aria-hidden="true" className="app-sidebar">
        <div className="sidebar-brand-row">
          <span className="dashboard-loading-block dashboard-shell-loading-brand" />
        </div>
        <div className="app-nav dashboard-shell-loading-nav">
          {Array.from({ length: 8 }, (_, index) => (
            <span className="dashboard-loading-block dashboard-shell-loading-link" key={index} />
          ))}
        </div>
        <div className="sidebar-bottom">
          <span className="dashboard-loading-block dashboard-shell-loading-bottom" />
        </div>
      </aside>
      <div className="app-main">
        <header className="app-topbar">
          <span className="dashboard-loading-block dashboard-shell-loading-topbar" />
        </header>
        <main className="app-content">
          <DashboardRouteLoadingContent />
        </main>
      </div>
    </div>
  );
}
