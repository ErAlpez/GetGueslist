import Link from "next/link";
import { ArrowLeft, Sparkles, TicketCheck, Trophy } from "lucide-react";
import "./raffle.css";

export default function Loading() {
  return (
    <main className="live-raffle">
      <header className="live-raffle-topbar">
        <Link className="live-raffle-back" href="/dashboard/events">
          <ArrowLeft aria-hidden="true" size={16} /> Back to events
        </Link>
        <span aria-hidden="true" className="raffle-loading-block raffle-loading-event" />
        <span className="live-raffle-brand"><Sparkles aria-hidden="true" size={14} /> VenuGuestPass Live Draw</span>
      </header>

      <div className="live-raffle-layout">
        <section aria-label="Lucky draw" className="live-raffle-stage">
          <div className="live-raffle-kicker"><TicketCheck aria-hidden="true" size={14} /> CHECKED-IN GUESTS ONLY</div>
          <h1>Live Raffle</h1>
          <p className="live-raffle-description">One fair draw from your arrivals. Winners stay out of the pool until you reset.</p>
          <div className="raffle-slot">
            <span className="raffle-slot-label" role="status">Preparing your raffle</span>
            <span aria-hidden="true" className="raffle-loading-block raffle-loading-name" />
            <div className="raffle-slot-glow" aria-hidden="true" />
          </div>
          <div className="live-raffle-controls">
            <button className="live-raffle-draw" disabled type="button">
              <Sparkles aria-hidden="true" size={17} /> Spin The Draw
            </button>
          </div>
          <div aria-hidden="true" className="live-raffle-stats">
            <span className="raffle-loading-block raffle-loading-stat" />
            <span className="raffle-loading-block raffle-loading-stat" />
          </div>
        </section>

        <aside aria-label="Raffle winners" className="live-raffle-history">
          <div className="live-raffle-history-heading">
            <span className="live-raffle-trophy"><Trophy aria-hidden="true" size={17} /></span>
            <div><h2>Winners</h2><p>Preparing winner history</p></div>
          </div>
          <div aria-hidden="true" className="raffle-loading-history">
            <span className="raffle-loading-block" />
            <span className="raffle-loading-block" />
            <span className="raffle-loading-block" />
          </div>
        </aside>
      </div>
    </main>
  );
}
