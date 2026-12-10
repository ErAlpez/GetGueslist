"use client";

import { useState } from "react";
import { Check, QrCode, RotateCcw, ScanLine } from "lucide-react";

type DemoStatus = "ready" | "checked-in" | "already-checked-in";

export type LandingCheckInDemoCopy = {
  ariaLabel: string;
  kicker: string;
  title: string;
  description: string;
  generalAdmission: string;
  ready: string;
  checkedIn: string;
  alreadyCheckedIn: string;
  scanTicket: string;
  scanAgain: string;
  startOver: string;
  footnote: string;
};

export function LandingCheckInDemo({ copy }: { copy: LandingCheckInDemoCopy }) {
  const [status, setStatus] = useState<DemoStatus>("ready");

  function scanSampleTicket() {
    setStatus((current) => current === "ready" ? "checked-in" : "already-checked-in");
  }

  return (
    <div aria-label={copy.ariaLabel} className="landing-checkin-demo" role="group">
      <div className="landing-checkin-demo-heading">
        <div>
          <span className="landing-checkin-demo-kicker">{copy.kicker}</span>
          <h3>{copy.title}</h3>
        </div>
        <span aria-hidden="true" className="landing-checkin-demo-icon"><ScanLine size={17} /></span>
      </div>
      <p className="landing-checkin-demo-description">
        {copy.description}
      </p>
      <div className="landing-demo-ticket">
        <div aria-hidden="true" className="landing-demo-ticket-qr"><QrCode size={64} strokeWidth={1.5} /></div>
        <div className="landing-demo-ticket-details">
          <span>Gather &amp; Grow</span>
          <strong>Jamie Chen</strong>
          <small>{copy.generalAdmission} · #GG-0248</small>
        </div>
      </div>
      <div className={`landing-demo-status landing-demo-status-${status}`} role="status" aria-live="polite">
        <span aria-hidden="true">{status === "ready" ? <ScanLine size={15} /> : <Check size={15} />}</span>
        {status === "ready" ? copy.ready : status === "checked-in" ? copy.checkedIn : copy.alreadyCheckedIn}
      </div>
      <div className="landing-demo-actions">
        <button
          className="landing-demo-scan-button"
          disabled={status === "already-checked-in"}
          onClick={scanSampleTicket}
          type="button"
        >
          <ScanLine aria-hidden="true" size={15} />
          {status === "ready" ? copy.scanTicket : copy.scanAgain}
        </button>
        {status !== "ready" && (
          <button className="landing-demo-reset-button" onClick={() => setStatus("ready")} type="button">
            <RotateCcw aria-hidden="true" size={14} />
            {copy.startOver}
          </button>
        )}
      </div>
      <p className="landing-checkin-demo-footnote">{copy.footnote}</p>
    </div>
  );
}
