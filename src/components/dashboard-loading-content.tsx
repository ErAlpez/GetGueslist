function LoadingBlock({ className }: { className: string }) {
  return <span aria-hidden="true" className={`dashboard-loading-block ${className}`} />;
}

function LoadingPanelHeading({ action = false }: { action?: boolean }) {
  return (
    <div className="panel-heading-row">
      <div>
        <LoadingBlock className="dashboard-loading-panel-title" />
        <LoadingBlock className="dashboard-loading-panel-description" />
      </div>
      {action && <LoadingBlock className="dashboard-loading-panel-action" />}
    </div>
  );
}

function LoadingEventRows() {
  return (
    <div className="dashboard-event-list" aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => (
        <div className="dashboard-event dashboard-loading-event" key={index}>
          <LoadingBlock className="dashboard-loading-event-date" />
          <span className="dashboard-event-copy">
            <LoadingBlock className="dashboard-loading-event-name" />
            <LoadingBlock className="dashboard-loading-event-meta" />
          </span>
          <LoadingBlock className="dashboard-loading-event-status" />
          <LoadingBlock className="dashboard-loading-event-count" />
        </div>
      ))}
    </div>
  );
}

function LoadingRegistrationRows() {
  return (
    <div className="registration-list" aria-hidden="true">
      {Array.from({ length: 3 }, (_, index) => (
        <div className="registration-row dashboard-loading-registration" key={index}>
          <LoadingBlock className="dashboard-loading-registration-avatar" />
          <span className="registration-copy">
            <LoadingBlock className="dashboard-loading-registration-name" />
            <LoadingBlock className="dashboard-loading-registration-event" />
          </span>
          <LoadingBlock className="dashboard-loading-registration-time" />
        </div>
      ))}
    </div>
  );
}

function LoadingActivityRows() {
  return (
    <div className="recent-checkin-list" aria-hidden="true">
      {Array.from({ length: 3 }, (_, index) => (
        <div className="recent-checkin-row dashboard-loading-activity" key={index}>
          <LoadingBlock className="dashboard-loading-activity-icon" />
          <span className="recent-checkin-copy">
            <LoadingBlock className="dashboard-loading-activity-name" />
            <LoadingBlock className="dashboard-loading-activity-event" />
          </span>
          <LoadingBlock className="dashboard-loading-activity-time" />
        </div>
      ))}
    </div>
  );
}

export function DashboardOverviewSkeleton({ includeHeading = true }: { includeHeading?: boolean } = {}) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading dashboard overview"
      className="dashboard-loading dashboard-overview-skeleton"
      role="status"
    >
      {includeHeading && (
        <div aria-hidden="true" className="page-heading-row dashboard-loading-page-heading">
          <div>
            <LoadingBlock className="dashboard-loading-kicker" />
            <LoadingBlock className="dashboard-loading-title" />
            <LoadingBlock className="dashboard-loading-description" />
          </div>
          <LoadingBlock className="dashboard-loading-heading-action" />
        </div>
      )}

      <section aria-hidden="true" className="stat-cards dashboard-stat-cards dashboard-loading-stat-cards">
        {Array.from({ length: 4 }, (_, index) => (
          <article className="stat-card" key={index}>
            <LoadingBlock className="dashboard-loading-stat-label" />
            <LoadingBlock className="dashboard-loading-stat-value" />
            <LoadingBlock className="dashboard-loading-stat-note" />
            <LoadingBlock className="dashboard-loading-stat-icon" />
          </article>
        ))}
      </section>

      <div aria-hidden="true" className="dashboard-grid">
        <section className="app-panel events-panel">
          <LoadingPanelHeading action />
          <LoadingEventRows />
        </section>

        <section className="app-panel usage-panel">
          <LoadingPanelHeading action />
          <div className="plan-summary dashboard-loading-plan-summary">
            <LoadingBlock className="dashboard-loading-plan-icon" />
            <span>
              <LoadingBlock className="dashboard-loading-plan-name" />
              <LoadingBlock className="dashboard-loading-plan-status" />
            </span>
          </div>
          <div className="usage-item">
            <div>
              <LoadingBlock className="dashboard-loading-usage-label" />
              <LoadingBlock className="dashboard-loading-usage-value" />
            </div>
            <LoadingBlock className="dashboard-loading-usage-bar" />
          </div>
          <div className="usage-item dashboard-loading-usage-secondary">
            <div>
              <LoadingBlock className="dashboard-loading-usage-label" />
              <LoadingBlock className="dashboard-loading-usage-value" />
            </div>
          </div>
          <div className="usage-footer">
            <LoadingBlock className="dashboard-loading-usage-footer" />
          </div>
        </section>

        <section className="app-panel registrations-panel">
          <LoadingPanelHeading action />
          <LoadingRegistrationRows />
        </section>

        <section className="app-panel attendance-summary-panel">
          <LoadingPanelHeading />
          <div className="attendance-summary-metric-row dashboard-loading-attendance">
            <div className="attendance-summary-metric-content">
              <LoadingBlock className="dashboard-loading-attendance-value" />
              <LoadingBlock className="dashboard-loading-attendance-caption" />
            </div>
            <LoadingBlock className="dashboard-loading-attendance-circle" />
          </div>
          <LoadingBlock className="dashboard-loading-attendance-bar" />
          <div className="attendance-summary-legend">
            <LoadingBlock className="dashboard-loading-attendance-legend" />
            <LoadingBlock className="dashboard-loading-attendance-legend" />
          </div>
        </section>
      </div>

      <div aria-hidden="true" className="dashboard-lower-grid">
        <section className="app-panel overview-trend-panel">
          <LoadingPanelHeading action />
          <div className="dashboard-loading-chart">
            {[32, 54, 42, 75, 50, 88, 63].map((height, index) => (
              <div className="dashboard-loading-chart-column" key={index}>
                <LoadingBlock className="dashboard-loading-chart-value" />
                <div className="dashboard-loading-chart-bar-wrap" style={{ height: `${height}%` }}>
                  <LoadingBlock className="dashboard-loading-chart-bar" />
                </div>
                <LoadingBlock className="dashboard-loading-chart-label" />
              </div>
            ))}
          </div>
        </section>
        <section className="app-panel overview-activity-panel">
          <LoadingPanelHeading action />
          <LoadingActivityRows />
        </section>
      </div>
    </div>
  );
}

export function DashboardLoadingContent({ includeHeading = true }: { includeHeading?: boolean } = {}) {
  return (
    <div aria-busy="true" aria-label="Loading dashboard page" className="dashboard-loading" role="status">
      {includeHeading && (
        <div className="dashboard-loading-heading">
          <LoadingBlock className="dashboard-loading-kicker" />
          <LoadingBlock className="dashboard-loading-title" />
          <LoadingBlock className="dashboard-loading-description" />
        </div>
      )}
      <div aria-hidden="true" className="dashboard-loading-stats">
        {Array.from({ length: 4 }, (_, index) => (
          <LoadingBlock className="dashboard-loading-stat" key={index} />
        ))}
      </div>
      <div aria-hidden="true" className="dashboard-loading-panels">
        <LoadingBlock className="dashboard-loading-panel" />
        <LoadingBlock className="dashboard-loading-panel" />
        <LoadingBlock className="dashboard-loading-panel" />
      </div>
    </div>
  );
}
