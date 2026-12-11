import type { ReactNode } from "react";
import { DashboardLoadingHeading } from "@/components/dashboard-loading-heading";

type DashboardRoute = "events" | "event-detail" | "attendees" | "tickets" | "check-in" | "reports" | "billing" | "settings" | "files" | "create-event" | "edit-event" | "add-guest" | "plans";

const routeHeadings: Record<DashboardRoute, { title: string; kicker: string; description: string }> = {
  events: { title: "My events", kicker: "EVENT MANAGEMENT", description: "Manage events and the details that bring them together." },
  "event-detail": { title: "Event details", kicker: "EVENT MANAGEMENT", description: "Preparing your event details." },
  attendees: { title: "Attendees", kicker: "ATTENDEE MANAGEMENT", description: "Search attendees and registrations across your workspace." },
  tickets: { title: "Tickets", kicker: "TICKETING", description: "Unique QR tickets issued to your guests." },
  "check-in": { title: "Check-in", kicker: "EVENT OPERATIONS", description: "Validate tickets and keep a live record of arrivals." },
  reports: { title: "Reports & analytics", kicker: "INSIGHTS", description: "Registration and attendance from your workspace data." },
  billing: { title: "Subscription & billing", kicker: "WORKSPACE", description: "Review your plan, usage, and billing history." },
  settings: { title: "Settings", kicker: "WORKSPACE", description: "Manage your workspace details and account access." },
  files: { title: "Workspace files", kicker: "WORKSPACE", description: "Shared files and attachments from your events." },
  "create-event": { title: "Create an event", kicker: "EVENT SETUP", description: "Start with the essentials. You can add guests and configure modules next." },
  "edit-event": { title: "Edit event", kicker: "EVENT SETUP", description: "Update your event details, timing, and contact information." },
  "add-guest": { title: "Add a guest", kicker: "GUEST REGISTRATION", description: "Manually register someone for your event." },
  plans: { title: "Plan management", kicker: "PLATFORM", description: "Manage plans and workspace subscriptions." },
};

function SkeletonBlock({ className }: { className: string }) {
  return <span aria-hidden="true" className={`dashboard-loading-block ${className}`} />;
}

function SkeletonHeading({ route }: { route: DashboardRoute }) {
  const { title, kicker, description } = routeHeadings[route];
  return (
    <div className="page-heading-row dashboard-route-skeleton-heading">
      <DashboardLoadingHeading title={title} kicker={kicker} description={description} />
      {route === "check-in" ? (
        <div aria-hidden="true" className="dashboard-route-skeleton-header-actions">
          <SkeletonBlock className="dashboard-route-skeleton-header-action-small" />
          <SkeletonBlock className="dashboard-route-skeleton-action" />
        </div>
      ) : !["settings", "files", "event-detail", "create-event", "edit-event", "add-guest", "plans"].includes(route) ? (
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
  if (route === "events" || route === "attendees" || route === "files") {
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

  if (route === "create-event" || route === "edit-event" || route === "add-guest") {
    return (
      <>
        <SkeletonPanel className="dashboard-route-skeleton-event-wide" />
        <SkeletonPanel className="dashboard-route-skeleton-event-wide" />
      </>
    );
  }

  if (route === "reports" || route === "plans") {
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
      aria-label={`Loading ${routeHeadings[route].title}`}
      className={`dashboard-route-skeleton dashboard-route-skeleton-${route}`}
      role="status"
    >
      <SkeletonHeading route={route} />
      <RouteSkeletonContent route={route} />
    </div>
  );
}
