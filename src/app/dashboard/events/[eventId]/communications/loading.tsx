import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";

export default function Loading() {
  return (
    <main aria-busy="true" className="event-communications-page">
      <Link className="event-communications-back" href="/dashboard/events">
        <ArrowLeft aria-hidden="true" size={15} /> Back to events
      </Link>
      <header className="page-heading-row">
        <div>
          <div className="page-kicker">EVENT OPERATIONS</div>
          <h1>Automated deliveries</h1>
          <p>Certificate, reminder, and follow-up status.</p>
        </div>
        <Mail aria-hidden="true" size={19} />
      </header>
      <section className="app-panel event-communications-panel">
        <div className="panel-heading-row">
          <div><h2>Delivery history</h2><p>Failed items can be retried. Sent means the email provider accepted the message.</p></div>
        </div>
        <p role="status">Preparing delivery history</p>
        <span aria-hidden="true" className="dashboard-loading-block dashboard-route-skeleton-panel-content" />
      </section>
    </main>
  );
}
