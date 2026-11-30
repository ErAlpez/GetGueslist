"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, RotateCw } from "lucide-react";
import { postDashboardMutation } from "@/components/dashboard-mutation-request";
import { showToast, updateToast } from "@/components/toast-provider";

export type EventDeliveryRow = {
  id: string;
  guestName: string;
  kind: "PRE_EVENT_REMINDER" | "POST_EVENT_FOLLOWUP" | "ATTENDANCE_CERTIFICATE";
  status: "PENDING" | "PROCESSING" | "SENT" | "FAILED" | "SKIPPED";
  attempts: number;
  scheduledAt: string;
  sentAt: string | null;
};

function getDeliveryLabel(kind: EventDeliveryRow["kind"]) {
  if (kind === "ATTENDANCE_CERTIFICATE") return "Attendance certificate";
  return kind === "PRE_EVENT_REMINDER" ? "Event reminder" : "Event follow-up";
}

function getStatusLabel(delivery: EventDeliveryRow) {
  if (delivery.status === "PENDING") return "Queued";
  if (delivery.status === "PROCESSING") {
    return delivery.kind === "ATTENDANCE_CERTIFICATE" ? "Generating and sending" : "Sending";
  }
  if (delivery.status === "SENT") return "Sent";
  if (delivery.status === "FAILED") return "Failed";
  return "Skipped";
}

export function EventDeliveryList({
  eventId,
  rows,
  locale,
  timeZone,
}: {
  eventId: string;
  rows: EventDeliveryRow[];
  locale: string;
  timeZone: string;
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  function retry(deliveryId: string) {
    if (pendingId) return;
    setError("");
    setPendingId(deliveryId);
    const toastId = showToast("Queueing delivery retry...", "loading", { deduplicate: false });
    startTransition(async () => {
      const formData = new FormData();
      formData.set("eventId", eventId);
      formData.set("deliveryId", deliveryId);
      try {
        const payload = await postDashboardMutation("delivery-retry", formData);
        const result = typeof payload === "object" && payload !== null && "result" in payload
          ? payload.result
          : null;
        if (typeof result !== "object" || result === null || !("success" in result) || result.success !== true) {
          const message = typeof result === "object" && result !== null && "error" in result && typeof result.error === "string"
            ? result.error
            : "This delivery could not be queued for retry.";
          setError(message);
          updateToast(toastId, message, "error");
          return;
        }
        updateToast(toastId, "Delivery queued for retry.", "success");
        router.refresh();
      } catch (requestError) {
        const message = requestError instanceof Error ? requestError.message : "This delivery could not be queued for retry.";
        setError(message);
        updateToast(toastId, message, "error");
      } finally {
        setPendingId(null);
      }
    });
  }

  return (
    <div className="event-delivery-list">
      {error && <p className="form-message form-error" role="alert">{error}</p>}
      {rows.length === 0 ? (
        <p className="event-delivery-empty">No certificate, reminder, or follow-up deliveries have been queued for this event.</p>
      ) : (
        <div className="event-delivery-table-wrap">
          <table>
            <caption>Automated delivery status</caption>
            <thead>
              <tr><th scope="col">Guest</th><th scope="col">Delivery</th><th scope="col">Status</th><th scope="col">Scheduled / sent</th><th scope="col">Attempts</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{row.guestName}</th>
                  <td>{getDeliveryLabel(row.kind)}</td>
                  <td><span className={`event-delivery-status event-delivery-status-${row.status.toLowerCase()}`}>{getStatusLabel(row)}</span></td>
                  <td><time dateTime={row.sentAt ?? row.scheduledAt}>{new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(row.sentAt ?? row.scheduledAt))}</time></td>
                  <td>{row.attempts}</td>
                  <td>
                    {row.status === "FAILED" && (
                      <button
                        aria-label={`Retry ${getDeliveryLabel(row.kind)} for ${row.guestName}`}
                        className="event-delivery-retry"
                        disabled={isPending}
                        onClick={() => retry(row.id)}
                        type="button"
                      >
                        {pendingId === row.id ? <LoaderCircle aria-hidden="true" className="spin" size={14} /> : <RotateCw aria-hidden="true" size={14} />}
                        Retry
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="event-delivery-note" role="status">A delivery is marked Sent only after the email provider confirms acceptance.</p>
    </div>
  );
}
