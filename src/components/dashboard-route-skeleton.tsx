import type { ReactNode } from "react";

type DashboardRoute = "events" | "event-detail" | "attendees" | "tickets" | "check-in" | "reports" | "billing" | "settings";

const routeTitles: Record<DashboardRoute, string> = {
  events: "My events",
  "event-detail": "Event details",
  attendees: "Attendees",
  tickets: "Tickets",
  "check-in": "Check-in",
  reports: "Reports and analytics",
  billing: "Subscription and billing",
  settings: "Settings",
};

function SkeletonBlock({ className }: { className: string }) {
  return <span aria-hidden="true" className={`dashboard-loading-block ${className}`} />;
}

function SkeletonHeading({ route }: { route: DashboardRoute }) {
  return (
    <div aria-hidden="true" className="dashboard-route-skeleton-heading">
      <div>
        <SkeletonBlock className="dashboard-route-skeleton-kicker" />
        <SkeletonBlock className="dashboard-route-skeleton-title" />
        <SkeletonBlock className="dashboard-route-skeleton-description" />
      </div>
      {route === "check-in" ? (
        <div aria-hidden="true" className="dashboard-route-skeleton-header-actions">
          <SkeletonBlock className="dashboard-route-skeleton-header-action-small" />
          <SkeletonBlock className="dashboard-route-skeleton-action" />
        </div>
      ) : route !== "settings" ? (
        <SkeletonBlock className="dashboard-route-skeleton-action" />
      ) : null}
    </div>
  );
}

function SkeletonControls({ count }: { count: number }) {
  return (
    <div aria-hidden="true" className="dashboard-route-skeleton-controls">
      {Array.from({ length: count }, (_, index) => (
        <SkeletonBlock className="dashboard-route-skeleton-control" key={index} />
      ))}
    </div>
  );
}

function SkeletonTable({ columns }: { columns: 5 | 6 }) {
  return (
    <div aria-hidden="true" className={`dashboard-route-skeleton-table dashboard-route-skeleton-table-${columns}`}>
      <div className="dashboard-route-skeleton-table-row dashboard-route-skeleton-table-header">
        {Array.from({ length: columns }, (_, index) => (
          <SkeletonBlock className="dashboard-route-skeleton-cell" key={index} />
        ))}
      </div>
      {Array.from({ length: 6 }, (_, row) => (
        <div className="dashboard-route-skeleton-table-row" key={row}>
          {Array.from({ length: columns }, (_, column) => (
            <SkeletonBlock
              className={`dashboard-route-skeleton-cell dashboard-route-skeleton-cell-${column % 3}`}
              key={column}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function SkeletonPanel({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return (
    <div aria-hidden="true" className={`dashboard-route-skeleton-panel ${className}`}>
      <SkeletonBlock className="dashboard-route-skeleton-panel-title" />
      <SkeletonBlock className="dashboard-route-skeleton-panel-copy" />
      {children ?? <SkeletonBlock className="dashboard-route-skeleton-panel-content" />}
    </div>
  );
}

function RouteSkeletonContent({ route }: { route: DashboardRoute }) {
  if (route === "events" || route === "attendees") {
    const columnCount = route === "events" ? 6 : 5;
    return (
      <div className="dashboard-route-skeleton-listing">
        <SkeletonControls count={route === "attendees" ? 4 : 2} />
        <SkeletonTable columns={columnCount} />
      </div>
    );
  }

  if (route === "tickets") {
    return (
      <>
        <SkeletonControls count={2} />
        <SkeletonTable columns={5} />
      </>
    );
  }

  if (route === "event-detail") {
    return (
      <>
        <div aria-hidden="true" className="dashboard-route-skeleton-event-hero">
          <SkeletonBlock className="dashboard-route-skeleton-event-kicker" />
          <SkeletonBlock className="dashboard-route-skeleton-event-title" />
          <SkeletonBlock className="dashboard-route-skeleton-event-description" />
          <div className="dashboard-route-skeleton-event-meta">
            <SkeletonBlock className="dashboard-route-skeleton-event-meta-item" />
            <SkeletonBlock className="dashboard-route-skeleton-event-meta-item" />
            <SkeletonBlock className="dashboard-route-skeleton-event-meta-item" />
          </div>
        </div>
        <div aria-hidden="true" className="dashboard-route-skeleton-event-tabs">
          {Array.from({ length: 7 }, (_, index) => (
            <SkeletonBlock className="dashboard-route-skeleton-event-tab" key={index} />
          ))}
        </div>
        <div aria-hidden="true" className="dashboard-route-skeleton-event-grid">
          <SkeletonPanel className="dashboard-route-skeleton-event-overview">
            <div className="dashboard-route-skeleton-event-metrics">
              <SkeletonBlock className="dashboard-route-skeleton-event-metric" />
              <SkeletonBlock className="dashboard-route-skeleton-event-metric" />
              <SkeletonBlock className="dashboard-route-skeleton-event-metric" />
            </div>
            <SkeletonBlock className="dashboard-route-skeleton-panel-content" />
          </SkeletonPanel>
          <SkeletonPanel className="dashboard-route-skeleton-event-modules" />
        </div>
        <SkeletonPanel className="dashboard-route-skeleton-event-wide" />
      </>
    );
  }

  if (route === "check-in") {
    return (
      <div aria-hidden="true" className="dashboard-route-skeleton-checkin">
        <SkeletonPanel className="dashboard-route-skeleton-scanner">
          <SkeletonBlock className="dashboard-route-skeleton-scanner-frame" />
        </SkeletonPanel>
        <SkeletonPanel className="dashboard-route-skeleton-manual">
          <SkeletonBlock className="dashboard-route-skeleton-control" />
          <SkeletonBlock className="dashboard-route-skeleton-manual-row" />
          <SkeletonBlock className="dashboard-route-skeleton-manual-row" />
        </SkeletonPanel>
      </div>
    );
  }

  if (route === "reports") {
    return (
      <>
        <SkeletonControls count={4} />
        <div aria-hidden="true" className="dashboard-route-skeleton-stats">
          {Array.from({ length: 4 }, (_, index) => (
            <SkeletonBlock className="dashboard-route-skeleton-stat" key={index} />
          ))}
        </div>
        <div aria-hidden="true" className="dashboard-route-skeleton-reports">
          <SkeletonPanel />
          <SkeletonPanel />
        </div>
        <SkeletonPanel className="dashboard-route-skeleton-activity" />
      </>
    );
  }

  if (route === "billing") {
    return (
      <>
        <div aria-hidden="true" className="dashboard-route-skeleton-billing">
          <SkeletonPanel />
          <SkeletonPanel />
        </div>
        <div aria-hidden="true" className="dashboard-route-skeleton-plans">
          <SkeletonPanel />
          <SkeletonPanel />
          <SkeletonPanel />
          <SkeletonPanel />
        </div>
      </>
    );
  }

  return (
    <>
      <div aria-hidden="true" className="dashboard-route-skeleton-settings">
        <SkeletonPanel />
        <SkeletonPanel />
      </div>
      <div aria-hidden="true" className="dashboard-route-skeleton-settings-secondary">
        <SkeletonPanel />
        <div>
          <SkeletonPanel />
          <SkeletonPanel />
        </div>
      </div>
    </>
  );
}

export function DashboardRouteSkeleton({ route }: { route: DashboardRoute }) {
  return (
    <div
      aria-busy="true"
      aria-label={`Loading ${routeTitles[route]}`}
      className={`dashboard-route-skeleton dashboard-route-skeleton-${route}`}
      role="status"
    >
      <SkeletonHeading route={route} />
      <RouteSkeletonContent route={route} />
    </div>
  );
}
