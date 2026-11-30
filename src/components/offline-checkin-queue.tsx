"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, LoaderCircle, RotateCw, Trash2, Wifi, WifiOff } from "lucide-react";
import {
  dismissOfflineCheckIn,
  offlineCheckInQueueEvent,
  readOfflineQueue,
  syncOfflineCheckIns,
  type QueuedCheckIn,
} from "@/lib/offline-checkin";

export function OfflineCheckInQueue({
  eventId,
  ownerKey,
  deviceId,
}: {
  eventId: string;
  ownerKey: string;
  deviceId: string;
}) {
  const router = useRouter();
  const [queue, setQueue] = useState<QueuedCheckIn[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const syncingRef = useRef(false);

  const refresh = useCallback(() => {
    try {
      setQueue(readOfflineQueue(ownerKey, eventId));
      setError("");
    } catch (queueError) {
      setError(queueError instanceof Error ? queueError.message : "The offline scan queue could not be read.");
    }
  }, [eventId, ownerKey]);

  const sync = useCallback(async (queueId?: string) => {
    if (syncingRef.current || !navigator.onLine) return;
    syncingRef.current = true;
    setBusy(true);
    setError("");
    try {
      const report = await syncOfflineCheckIns(ownerKey, eventId, deviceId, queueId);
      refresh();
      if (report.confirmed > 0) router.refresh();
    } catch (syncError) {
      setError(syncError instanceof Error ? syncError.message : "Could not sync offline scans.");
    } finally {
      syncingRef.current = false;
      setBusy(false);
    }
  }, [deviceId, eventId, ownerKey, refresh, router]);

  useEffect(() => {
    const updateConnection = () => setOnline(navigator.onLine);
    const syncPending = () => {
      refresh();
      if (navigator.onLine) void sync();
    };
    window.addEventListener("online", syncPending);
    window.addEventListener("offline", updateConnection);
    window.addEventListener(offlineCheckInQueueEvent, refresh);
    const connectionTimer = window.setTimeout(updateConnection, 0);
    const refreshTimer = window.setTimeout(refresh, 0);
    const syncTimer = navigator.onLine ? window.setTimeout(() => void sync(), 0) : null;
    return () => {
      window.clearTimeout(connectionTimer);
      window.clearTimeout(refreshTimer);
      if (syncTimer !== null) window.clearTimeout(syncTimer);
      window.removeEventListener("online", syncPending);
      window.removeEventListener("offline", updateConnection);
      window.removeEventListener(offlineCheckInQueueEvent, refresh);
    };
  }, [refresh, sync]);

  function dismiss(queueId: string) {
    try {
      dismissOfflineCheckIn(ownerKey, eventId, queueId);
      refresh();
    } catch (dismissError) {
      setError(dismissError instanceof Error ? dismissError.message : "Could not dismiss this offline scan.");
    }
  }

  return (
    <section aria-label="Connection and pending scans" className="offline-checkin-queue">
      <p className="offline-checkin-connection" role="status">
        {online ? <Wifi aria-hidden="true" size={15} /> : <WifiOff aria-hidden="true" size={15} />}
        {online ? "Online — check-ins are confirmed by the server." : "Offline — new scans will remain pending until confirmed."}
      </p>
      {error && <p className="offline-checkin-error" role="alert">{error}</p>}
      {queue.length > 0 && (
        <div className="offline-checkin-queue-list">
          <div className="offline-checkin-queue-heading">
            <strong>Scans awaiting resolution</strong>
            <button disabled={busy || !online} onClick={() => void sync()} type="button">
              {busy ? <LoaderCircle aria-hidden="true" className="spin" size={14} /> : <RotateCw aria-hidden="true" size={14} />}
              Retry pending
            </button>
          </div>
          <ul>
            {queue.map((item) => (
              <li className={`offline-checkin-item offline-checkin-item-${item.status}`} key={item.queueId}>
                <span aria-hidden="true" className="offline-checkin-item-icon">
                  {item.status === "confirmed"
                    ? <Check size={16} />
                    : item.status === "pending"
                      ? <LoaderCircle className={busy ? "spin" : ""} size={16} />
                      : <AlertCircle size={16} />}
                </span>
                <span className="offline-checkin-item-copy">
                  <strong>
                    {item.status === "confirmed" ? "Server confirmed" : item.status === "pending" ? "Not confirmed — pending" : "Needs staff review"}
                  </strong>
                  <small>{item.message ?? "This scan has not been confirmed by the server."}</small>
                  <time dateTime={item.queuedAt}>Scanned {new Date(item.queuedAt).toLocaleTimeString()}</time>
                </span>
                <span className="offline-checkin-item-actions">
                  {item.status === "pending" && (
                    <button
                      aria-label="Retry this pending scan"
                      disabled={busy || !online}
                      onClick={() => void sync(item.queueId)}
                      type="button"
                    >
                      <RotateCw aria-hidden="true" size={14} /> Retry
                    </button>
                  )}
                  {item.status !== "pending" && (
                    <button
                      aria-label="Dismiss resolved scan"
                      onClick={() => dismiss(item.queueId)}
                      type="button"
                    >
                      <Trash2 aria-hidden="true" size={14} /> Dismiss
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
