"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Html5Qrcode } from "html5-qrcode";
import { Camera, Check, LoaderCircle, LogOut, Pause, ShieldCheck, Volume2, VolumeX, X } from "lucide-react";
import { localizeNode } from "@/lib/localization";
import { OfflineCheckInQueue } from "@/components/offline-checkin-queue";
import { queueOfflineCheckIn } from "@/lib/offline-checkin";
import { createCheckInId } from "@/lib/check-in-id";
import { endMobileCheckIn, pairMobileCheckIn, validateCheckInWithRetry } from "@/lib/api";
import { BrandMark } from "@/components/brand-mark";
import { showToast, updateToast } from "@/components/toast-provider";
import { useCheckInFeedback } from "@/components/use-check-in-feedback";
import "./mobile-checkin.css";

type CheckInResult = {
  result:
    | "checked_in"
    | "claimed"
    | "already_claimed"
    | "checkpoint_full"
    | "invalid_checkpoint"
    | "main_checkin_required"
    | "already_checked_in"
    | "invalid_ticket"
    | "ticket_unavailable"
    | "expired"
    | "invalid_request"
    | "idempotency_conflict"
    | "unauthorized"
    | "forbidden";
  message?: string;
  attendeeName?: string;
  eventName?: string;
  checkpointName?: string;
  checkedInAt?: string;
  certificateEmailStatus?: "queued" | "generating" | "sent" | "failed" | "no_email";
};

type CheckpointOption = {
  id: string;
  name: string;
  claimedCount: number;
  capacity: number | null;
};

function extractToken(value: string) {
  try {
    const url = new URL(value);
    const segments = url.pathname.split("/").filter(Boolean);
    if (segments.length === 2 && segments[0] === "t") return segments[1];
  } catch {
    return value.trim();
  }
  return value.trim();
}

function responseMessage(payload: CheckInResult) {
  if (payload.result === "claimed") {
    return `${payload.checkpointName ?? "Checkpoint"} claimed${payload.attendeeName ? ` for ${payload.attendeeName}` : "."}`;
  }
  if (payload.result === "checked_in") {
    const checkedIn = `Checked in${payload.attendeeName ? `: ${payload.attendeeName}` : "."}`;
    const checkedInAt = payload.checkedInAt
      ? ` at ${new Date(payload.checkedInAt).toLocaleTimeString()}`
      : "";
    const certificateStatus = payload.certificateEmailStatus === "queued"
      ? " Certificate queued for delivery."
      : payload.certificateEmailStatus === "generating"
        ? " Certificate is being generated and sent."
        : payload.certificateEmailStatus === "failed"
          ? " Certificate delivery failed; the guest can download it from their ticket page."
          : payload.certificateEmailStatus === "no_email"
            ? " No email is saved; the guest can download the certificate from their ticket page."
            : payload.certificateEmailStatus === "sent"
              ? " Certificate emailed."
              : "";
    return `${checkedIn}${checkedInAt}.${certificateStatus}`;
  }
  if (payload.result === "already_checked_in") {
    const time = payload.checkedInAt ? ` at ${new Date(payload.checkedInAt).toLocaleTimeString()}` : "";
    return `${payload.attendeeName ?? "This guest"} was already checked in${time}.`;
  }
  return payload.message ?? "This ticket could not be checked in.";
}

function MobileCheckinScanner({
  eventId,
  checkpoints,
  queueOwnerKey,
}: {
  eventId: string;
  checkpoints: CheckpointOption[];
  queueOwnerKey: string;
}) {
  const router = useRouter();
  const { muted, toggleMuted, notify } = useCheckInFeedback();
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const processingRef = useRef(false);
  const lastScanRef = useRef<{ key: string; at: number } | null>(null);
  const resumeTimerRef = useRef<number | null>(null);
  const activityRefreshTimerRef = useRef<number | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkpointId, setCheckpointId] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);
  const [retrying, setRetrying] = useState(false);
  const activeCheckpointId = checkpoints.some((checkpoint) => checkpoint.id === checkpointId) ? checkpointId : "";
  const cameraStartingRef = useRef(false);
  const mountedRef = useRef(false);
  const refreshActivityAfterIdle = useCallback(() => {
    if (activityRefreshTimerRef.current !== null) window.clearTimeout(activityRefreshTimerRef.current);
    activityRefreshTimerRef.current = window.setTimeout(() => {
      activityRefreshTimerRef.current = null;
      router.refresh();
    }, 5_000);
  }, [router]);

  const finishScan = useCallback((message: string, success: boolean, shouldResume: boolean) => {
    setChecking(false);
    setResult({ success, message });
    notify(success);
    if (!shouldResume) return;

    resumeTimerRef.current = window.setTimeout(() => {
      resumeTimerRef.current = null;
      const scanner = scannerRef.current;
      if (scanner?.isScanning) {
        scanner.resume();
        processingRef.current = false;
        setResult(null);
      }
    }, success ? 300 : 500);
  }, [notify]);

  const handleScan = useCallback(async (decodedText: string) => {
    if (processingRef.current) return;
    const token = extractToken(decodedText);
    const scanKey = `${activeCheckpointId}\0${token}`;
    if (lastScanRef.current?.key === scanKey && Date.now() - lastScanRef.current.at < 3_000) return;
    lastScanRef.current = { key: scanKey, at: Date.now() };
    processingRef.current = true;
    scannerRef.current?.pause(true);
    setError("");
    setResult(null);
    setChecking(true);
    setRetrying(false);
    const toastId = showToast(activeCheckpointId ? "Claiming checkpoint..." : "Checking in...");
    const idempotencyKey = createCheckInId();

    const queueUnconfirmedScan = (message: string) => {
      queueOfflineCheckIn({
        queueId: createCheckInId(),
        idempotencyKey,
        ownerKey: queueOwnerKey,
        eventId,
        token,
        deviceId: `mobile-${eventId}`,
        queuedAt: new Date().toISOString(),
      });
      updateToast(toastId, message, "error");
      finishScan(message, false, true);
    };

    try {
      const response = await validateCheckInWithRetry({
        eventId,
        token,
        idempotencyKey,
        ...(activeCheckpointId ? { checkpointId: activeCheckpointId } : {}),
      }, () => {
        setRetrying(true);
        updateToast(toastId, "Couldn’t confirm. Retrying with the same scan key...", "loading");
      });
      const payload = await response.json() as CheckInResult;
      if (response.status >= 500 || response.status === 408 || response.status === 429) {
        if (activeCheckpointId) {
          const message = "Couldn’t confirm this checkpoint claim. No claim is shown as complete; reconnect and retry.";
          updateToast(toastId, message, "error");
          finishScan(message, false, true);
        } else {
          try {
            queueUnconfirmedScan("Not confirmed. This scan is pending server confirmation.");
          } catch (queueError) {
            const message = queueError instanceof Error
              ? `Couldn’t confirm or save this scan: ${queueError.message}`
              : "Couldn’t confirm or save this scan. Keep the ticket available and retry online.";
            updateToast(toastId, message, "error");
            finishScan(message, false, true);
          }
        }
        return;
      }
      if (payload.result === "checked_in" || payload.result === "claimed") refreshActivityAfterIdle();
      if (response.status === 401 || response.status === 403) {
        updateToast(toastId, payload.message ?? "This phone no longer has access to check in.", "error");
        setBlocked(true);
        finishScan(payload.message ?? "This phone no longer has access to check in.", false, false);
        const scanner = scannerRef.current;
        if (scanner?.isScanning) {
          await scanner.stop();
          setCameraActive(false);
        }
        return;
      }

      const succeeded = response.ok && (payload.result === "checked_in" || payload.result === "claimed");
      updateToast(toastId, responseMessage(payload), succeeded ? "success" : "error");
      finishScan(responseMessage(payload), succeeded, true);
    } catch {
      if (activeCheckpointId) {
        const message = "Couldn’t confirm this checkpoint claim. It may have been recorded; reconnect and verify before retrying.";
        updateToast(toastId, message, "error");
        finishScan(message, false, true);
      } else {
        try {
          queueUnconfirmedScan("Not confirmed. This scan is pending server confirmation.");
        } catch (queueError) {
          const message = queueError instanceof Error
            ? `Couldn’t confirm or save this scan: ${queueError.message}`
            : "Couldn’t confirm or save this scan. Keep the ticket available and retry online.";
          updateToast(toastId, message, "error");
          finishScan(message, false, true);
        }
      }
    } finally {
      setRetrying(false);
    }
  }, [activeCheckpointId, eventId, finishScan, queueOwnerKey, refreshActivityAfterIdle]);

  useEffect(() => {
    mountedRef.current = true;

    const stopWhenHidden = () => {
      const scanner = scannerRef.current;
      if (document.visibilityState !== "hidden" || !scanner?.isScanning) return;
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
        resumeTimerRef.current = null;
      }
      processingRef.current = false;
      void scanner.stop().then(() => {
        setCameraActive(false);
      }).catch((stopError: unknown) => {
        console.error("Could not stop the phone scanner while hidden:", stopError);
      });
    };
    document.addEventListener("visibilitychange", stopWhenHidden);

    return () => {
      mountedRef.current = false;
      document.removeEventListener("visibilitychange", stopWhenHidden);
      if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
      if (activityRefreshTimerRef.current !== null) window.clearTimeout(activityRefreshTimerRef.current);
      const scanner = scannerRef.current;
      if (!scanner) return;
      if (scanner.isScanning) {
        void scanner.stop().then(() => scanner.clear()).catch((stopError: unknown) => {
          console.error("Could not stop the phone scanner cleanly:", stopError);
        });
      } else {
        scanner.clear();
      }
    };
  }, []);

  async function startCamera() {
    if (cameraStartingRef.current || cameraActive || blocked) return;

    cameraStartingRef.current = true;
    setCameraStarting(true);
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    processingRef.current = false;
    setError("");
    try {
      let scanner = scannerRef.current;
      if (!scanner) {
        let scannerLibrary: typeof import("html5-qrcode");
        try {
          scannerLibrary = await import("html5-qrcode");
        } catch (loadError) {
          const detail = loadError instanceof Error ? ` ${loadError.message}` : "";
          if (mountedRef.current) {
            setError(`Could not load the phone scanner. Check your connection and try again.${detail}`);
          }
          return;
        }
        if (!mountedRef.current || document.visibilityState === "hidden") return;
        const { Html5Qrcode, Html5QrcodeSupportedFormats } = scannerLibrary;
        scanner = new Html5Qrcode("mobile-checkin-reader", {
          verbose: false,
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        });
        scannerRef.current = scanner;
      }

      await scanner.start(
        { facingMode: "environment" },
        {
          fps: 6,
          qrbox: { width: 180, height: 180 },
          aspectRatio: 1,
          disableFlip: true,
          videoConstraints: {
            facingMode: "environment",
            width: { ideal: 960, max: 960 },
            height: { ideal: 540, max: 540 },
            frameRate: { ideal: 12, max: 15 },
          },
        },
        (decodedText) => void handleScan(decodedText),
        () => undefined,
      );
      if (!mountedRef.current || document.visibilityState === "hidden") {
        if (scanner.isScanning) await scanner.stop();
        return;
      }
      setCameraActive(true);
    } catch (cameraError) {
      const detail = cameraError instanceof Error ? ` ${cameraError.message}` : "";
      if (mountedRef.current) {
        setError(`Could not open the phone camera. Allow camera access and use a secure HTTPS connection.${detail}`);
      }
    } finally {
      cameraStartingRef.current = false;
      if (mountedRef.current) setCameraStarting(false);
    }
  }

  async function pauseCamera() {
    const scanner = scannerRef.current;
    if (!scanner?.isScanning) return;

    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    processingRef.current = false;

    try {
      await scanner.stop();
      setCameraActive(false);
      setResult(null);
    } catch (cameraError) {
      const detail = cameraError instanceof Error ? ` ${cameraError.message}` : "";
      setError(`Could not pause the phone camera.${detail}`);
    }
  }

  return (
    <div className="mobile-checkin-scanner">
      {checkpoints.length > 0 && (
        <>
          <div aria-label="Check-in mode" className="mobile-checkin-mode-switch" role="group">
            <button
              aria-pressed={!activeCheckpointId}
              className={!activeCheckpointId ? "active" : ""}
              disabled={cameraActive || checking}
              onClick={() => { setCheckpointId(""); setResult(null); }}
              type="button"
            >
              Entrance check-in
            </button>
            <button
              aria-pressed={Boolean(activeCheckpointId)}
              className={activeCheckpointId ? "active" : ""}
              disabled={cameraActive || checking}
              onClick={() => { setCheckpointId(activeCheckpointId || checkpoints[0].id); setResult(null); }}
              type="button"
            >
              Checkpoint claim
            </button>
          </div>
          {activeCheckpointId && (
            <label className="mobile-checkpoint-select">
              <span>Checkpoint to claim</span>
              <select
                disabled={cameraActive || checking}
                onChange={(event) => { setCheckpointId(event.target.value); setResult(null); }}
                value={activeCheckpointId}
              >
            {checkpoints.map((checkpoint) => (
              <option key={checkpoint.id} value={checkpoint.id}>
                {checkpoint.name} · {checkpoint.claimedCount}{checkpoint.capacity === null ? "" : `/${checkpoint.capacity}`}
              </option>
            ))}
              </select>
            </label>
          )}
          {cameraActive && <p className="mobile-checkin-mode-hint">Pause the camera before changing scan mode or checkpoint.</p>}
        </>
      )}
      <button
        aria-pressed={!muted}
        className="mobile-checkin-sound-toggle"
        onClick={toggleMuted}
        type="button"
      >
        {muted ? <VolumeX aria-hidden="true" size={16} /> : <Volume2 aria-hidden="true" size={16} />}
        {muted ? "Enable scan sounds" : "Mute scan sounds"}
      </button>
      <div className="mobile-checkin-camera" id="mobile-checkin-reader" />
      <OfflineCheckInQueue
        deviceId={`mobile-${eventId}`}
        eventId={eventId}
        ownerKey={queueOwnerKey}
      />
      {error && <p aria-live="polite" className="mobile-checkin-message mobile-checkin-error">{error}</p>}
      {result && (
        <p aria-live="polite" className={`mobile-checkin-message ${result.success ? "mobile-checkin-success" : "mobile-checkin-warning"}`}>
          {result.success ? <Check aria-hidden="true" size={18} /> : <X aria-hidden="true" size={18} />}
          {result.message}
        </p>
      )}
      {checking && <p className="mobile-checkin-progress" role="status"><LoaderCircle aria-hidden="true" className="spin" size={16} /> {retrying ? "Couldn’t confirm. Retrying…" : "Ticket scanned. Validating; check-in is not yet confirmed."}</p>}
      {blocked ? (
        <p className="mobile-checkin-message mobile-checkin-error">Ask the event admin to pair this phone again.</p>
      ) : (
        <button className="mobile-checkin-primary" disabled={checking || cameraStarting} onClick={() => void (cameraActive ? pauseCamera() : startCamera())} type="button">
          {cameraStarting ? <LoaderCircle aria-hidden="true" className="spin" size={17} /> : cameraActive ? <Pause aria-hidden="true" size={17} /> : <Camera aria-hidden="true" size={17} />}
          {cameraStarting ? "Preparing camera…" : cameraActive ? "Pause camera" : "Start camera"}
        </button>
      )}
      <p className="mobile-checkin-hint">Use the rear camera and hold the ticket QR code inside the frame. Pause the camera between check-ins to save battery and reduce heat.</p>
    </div>
  );
}

export function MobileCheckinPairing() {
  const router = useRouter();
  const [error, setError] = useState("");

  useEffect(() => {
    const pairingToken = new URLSearchParams(window.location.hash.slice(1)).get("pair");
    if (!pairingToken) return;

    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
    void pairMobileCheckIn(pairingToken).then(async (response) => {
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "This pairing code could not be used.");
      router.refresh();
    }).catch((pairingError: unknown) => {
      setError(pairingError instanceof Error ? pairingError.message : "This pairing code could not be used.");
    });
  }, [router]);

  return localizeNode((
    <main className="mobile-checkin-page">
      <section className="mobile-checkin-card">
        <div className="mobile-checkin-brand"><BrandMark className="mobile-checkin-brand-mark" /> VenuGuestPass</div>
        <div className="mobile-checkin-symbol"><ShieldCheck aria-hidden="true" size={23} /></div>
        <h1>Phone check-in</h1>
        <p className="mobile-checkin-intro">This phone can scan tickets for one event without opening the workspace dashboard.</p>
        <p className="mobile-checkin-hint">Open the one-time pairing QR provided by your event admin on this phone.</p>
        {error && <p aria-live="polite" className="mobile-checkin-message mobile-checkin-error">{error}</p>}
      </section>
    </main>
  ), "en");
}

export function MobileCheckinSession({
  checkpoints,
  deviceName,
  eventId,
  eventName,
  expiresAt,
}: {
  checkpoints: CheckpointOption[];
  deviceName: string;
  eventId: string;
  eventName: string;
  expiresAt: string;
}) {
  const router = useRouter();
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState("");

  async function endAccess() {
    setEnding(true);
    setError("");
    try {
      const response = await endMobileCheckIn();
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Phone access could not be ended.");
      router.refresh();
    } catch (endError) {
      setError(endError instanceof Error ? endError.message : "Phone access could not be ended.");
    } finally {
      setEnding(false);
    }
  }

  return localizeNode((
    <main className="mobile-checkin-page">
      <section className="mobile-checkin-card">
        <div className="mobile-checkin-brand"><BrandMark className="mobile-checkin-brand-mark" /> VenuGuestPass</div>
        <div className="mobile-checkin-session-heading">
          <div>
            <p className="mobile-checkin-label">SCANNER-ONLY ACCESS</p>
            <h1>{eventName}</h1>
            <p>{deviceName}</p>
          </div>
          <button aria-label="End phone access" className="mobile-checkin-end" disabled={ending} onClick={() => void endAccess()} type="button">
            {ending ? <LoaderCircle aria-hidden="true" className="spin" size={16} /> : <LogOut aria-hidden="true" size={16} />}
          </button>
        </div>
        <p className="mobile-checkin-expiry"><time dateTime={expiresAt}>Temporary access · valid for up to 12 hours</time></p>
        {error && <p aria-live="polite" className="mobile-checkin-message mobile-checkin-error">{error}</p>}
        <MobileCheckinScanner checkpoints={checkpoints} eventId={eventId} queueOwnerKey={`mobile:event:${eventId}`} />
      </section>
    </main>
  ), "en");
}
