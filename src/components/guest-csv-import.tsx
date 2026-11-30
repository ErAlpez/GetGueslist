"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Upload, X } from "lucide-react";
import { beginBackgroundJobToast, watchBackgroundJob } from "@/components/background-job-toast";
import { updateToast } from "@/components/toast-provider";
import {
  type GuestCsvImportState,
  type GuestCsvPreviewState,
} from "@/app/dashboard/attendees/actions";
import { postDashboardMutation } from "@/components/dashboard-mutation-request";

const csvTemplate = [
  "First name,Last name,Email,Phone,Company,Position,Category",
  "Jordan,Lee,jordan@example.com,+639171234567,Acme,Designer,GENERAL",
  "Taylor,Reed,taylor@example.com,,,,VIP",
].join("\r\n");
const csvTemplateHref = `data:text/csv;charset=utf-8,${encodeURIComponent(csvTemplate)}`;

export function GuestCsvImport({
  events,
  initialEventId,
}: {
  events: Array<{ id: string; name: string }>;
  initialEventId: string;
}) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [eventId, setEventId] = useState(initialEventId);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<GuestCsvPreviewState | null>(null);
  const [result, setResult] = useState<GuestCsvImportState | null>(null);
  const [actionError, setActionError] = useState("");
  const [pendingAction, setPendingAction] = useState<"preview" | "import" | null>(null);
  const isPending = pendingAction !== null;
  const [jobRunning, setJobRunning] = useState(false);
  const isBusy = isPending || jobRunning;
  const [isOpen, setIsOpen] = useState(false);

  const runPreview = () => {
    if (!eventId || !file) {
      setActionError(!eventId ? "Choose an event first." : "Choose a CSV file first.");
      return;
    }

    setActionError("");
    setResult(null);
    setPendingAction("preview");
    void (async () => {
      try {
        const formData = new FormData();
        formData.set("eventId", eventId);
        formData.set("file", file);
        const response = await postDashboardMutation("attendee-preview", formData);
        if (typeof response !== "object" || response === null || !("result" in response)) {
          throw new Error("The CSV preview response was invalid.");
        }
        if (!isGuestCsvPreviewState(response.result)) throw new Error("The CSV preview response was invalid.");
        setPreview(response.result);
      } catch (error) {
        console.error("Could not preview guest CSV:", error);
        setActionError("Could not preview this file. Check your connection and try again.");
      } finally {
        setPendingAction(null);
      }
    })();
  };

  const runImport = () => {
    if (!eventId || !file || jobRunning) return;

    setActionError("");
    setResult(null);
    setPendingAction("import");
    setJobRunning(true);
    const toastId = beginBackgroundJobToast("Importing guests...");
    void (async () => {
      try {
        const formData = new FormData();
        formData.set("eventId", eventId);
        formData.set("file", file);
        const response = await postDashboardMutation("attendee-import", formData);
        if (typeof response !== "object" || response === null || !("result" in response)) {
          throw new Error("The guest import response was invalid.");
        }
        const queued = response.result;
        if (!isGuestCsvImportState(queued)) throw new Error("The guest import response was invalid.");
        if (queued.error) {
          updateToast(toastId, queued.error, "error");
          setResult(queued);
          setPendingAction(null);
          return;
        }
        if (!queued.jobId) throw new Error("Could not queue the guest import.");
        setPendingAction(null);
        const completed = await watchBackgroundJob(queued.jobId, toastId, (job) => {
          const result = readImportResult(job.result);
          if (!result) return "Guest import completed.";
          return `Imported ${result.importedCount} ${result.importedCount === 1 ? "guest" : "guests"}${result.skippedRows.length ? `; ${result.skippedRows.length} row${result.skippedRows.length === 1 ? "" : "s"} skipped` : ""}.`;
        });
        if (completed.status === "FAILED") {
          setResult({ error: completed.error ?? "The guest import could not be completed." });
          return;
        }

        const importResult = readImportResult(completed.result);
        if (!importResult) throw new Error("The guest import result was invalid.");
        setResult(importResult);
        if (importResult.importedCount) {
          setFile(null);
          setPreview(null);
          if (fileInput.current) fileInput.current.value = "";
          router.refresh();
        }
      } catch (error) {
        console.error("Could not import guest CSV:", error);
        const message = "Could not import this file. Check your connection and try again.";
        updateToast(toastId, message, "error");
        setActionError(message);
      } finally {
        setPendingAction(null);
        setJobRunning(false);
      }
    })();
  };

  const rows = preview?.rows ?? [];
  const readyCount = rows.filter((row) => row.error === null).length;
  const skippedCount = rows.length - readyCount;
  const issueRows = result?.skippedRows ?? [];

  return (
    <div className="guest-csv-import">
      <button
        aria-expanded={isOpen}
        className="button button-light guest-csv-import-trigger"
        onClick={() => setIsOpen((open) => !open)}
        type="button"
      >
        {isOpen ? <X size={14} /> : <Upload size={14} />}
        {isOpen ? "Close import" : "Import CSV"}
      </button>
      {isOpen && (
        <section aria-label="Import guests from CSV" className="guest-csv-import-popover">
          <div className="guest-csv-import-heading">
            <div><strong>Import guests</strong><p>Upload a CSV to create registrations and QR tickets.</p></div>
            <a download="attendees-import-template.csv" href={csvTemplateHref}>Download template</a>
          </div>
          <p className="guest-csv-import-help">
            Required columns: First name, Last name, Email. Phone, Company, Position, and Category are optional.
            Up to 1,000 guests per file; existing contacts are reused, and guests already registered are skipped.
            QR tickets are created but aren’t emailed automatically.
          </p>
          <label className="guest-csv-import-field">
            <span>Event</span>
            <select
              disabled={isBusy || events.length === 0}
              onChange={(event) => {
                setEventId(event.target.value);
                setPreview(null);
                setResult(null);
                setActionError("");
              }}
              value={eventId}
            >
              <option value="">Choose an event</option>
              {events.map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}
            </select>
          </label>
          <label className="guest-csv-import-field">
            <span>CSV file</span>
            <input
              accept=".csv,text/csv"
              disabled={isBusy}
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setPreview(null);
                setResult(null);
                setActionError("");
              }}
              ref={fileInput}
              type="file"
            />
          </label>
          <button
            className="button button-light guest-csv-import-preview"
            disabled={isBusy || !eventId || !file}
            onClick={runPreview}
            type="button"
          >
            {isPending && pendingAction === "preview" && <LoaderCircle className="spin" size={14} />}
            Preview guests
          </button>

          {preview?.error && <p className="form-message form-error" role="alert">{preview.error}</p>}
          {preview?.rows && (
            <div className="guest-csv-preview">
              <p className="guest-csv-preview-summary" role="status">
                {readyCount} ready to import · {skippedCount} will be skipped
              </p>
              <div className="guest-csv-preview-scroll">
                <table>
                  <thead><tr><th>Row</th><th>Guest</th><th>Email</th><th>Category</th><th>Result</th></tr></thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.rowNumber}>
                        <td>{row.rowNumber}</td>
                        <td>{[row.firstName, row.lastName].filter(Boolean).join(" ") || "—"}</td>
                        <td>{row.email || "—"}</td>
                        <td>{row.category.replaceAll("_", " ")}</td>
                        <td className={row.error ? "guest-csv-row-error" : "guest-csv-row-ready"}>
                          {row.error ?? "Ready"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button
                className="button button-dark app-primary-button guest-csv-import-submit"
                data-toast-managed="true"
                disabled={isBusy || readyCount === 0}
                onClick={runImport}
                type="button"
              >
                {(pendingAction === "import" || jobRunning) && <LoaderCircle className="spin" size={14} />}
                Import {readyCount} {readyCount === 1 ? "guest" : "guests"}
              </button>
            </div>
          )}

          {result?.error && <p className="form-message form-error" role="alert">{result.error}</p>}
          {result?.importedCount !== undefined && !result.error && (
            <>
              {result.importedCount === 0 && <p className="form-message" role="status">No guests were imported.</p>}
              {issueRows.length > 0 && (
                <details className="guest-csv-import-issues">
                  <summary>{issueRows.length} row{issueRows.length === 1 ? "" : "s"} skipped</summary>
                  <ul>{issueRows.map((issue) => <li key={`${issue.rowNumber}:${issue.message}`}>Row {issue.rowNumber}: {issue.message}</li>)}</ul>
                </details>
              )}
            </>
          )}
          {actionError && <p className="form-message form-error" role="alert">{actionError}</p>}
        </section>
      )}
    </div>
  );
}

function isGuestCsvPreviewState(value: unknown): value is GuestCsvPreviewState {
  if (typeof value !== "object" || value === null) return false;
  if ("error" in value && value.error !== undefined && typeof value.error !== "string") return false;
  if ("eventId" in value && value.eventId !== undefined && typeof value.eventId !== "string") return false;
  if (!("rows" in value) || value.rows === undefined) return true;
  return Array.isArray(value.rows) && value.rows.every((row) =>
    typeof row === "object" && row !== null
    && "rowNumber" in row && typeof row.rowNumber === "number"
    && "firstName" in row && typeof row.firstName === "string"
    && "lastName" in row && typeof row.lastName === "string"
    && "email" in row && typeof row.email === "string"
    && "phone" in row && typeof row.phone === "string"
    && "company" in row && typeof row.company === "string"
    && "position" in row && typeof row.position === "string"
    && "category" in row && typeof row.category === "string"
    && "error" in row && (typeof row.error === "string" || row.error === null),
  );
}

function isGuestCsvImportState(value: unknown): value is GuestCsvImportState {
  return typeof value === "object" && value !== null
    && (!("error" in value) || value.error === undefined || typeof value.error === "string")
    && (!("jobId" in value) || value.jobId === undefined || typeof value.jobId === "string")
    && (!("importedCount" in value) || value.importedCount === undefined || typeof value.importedCount === "number")
    && (!("skippedRows" in value) || value.skippedRows === undefined || (
      Array.isArray(value.skippedRows) && value.skippedRows.every((issue) =>
        typeof issue === "object" && issue !== null
        && "rowNumber" in issue && typeof issue.rowNumber === "number"
        && "message" in issue && typeof issue.message === "string",
      )
    ));
}

function readImportResult(value: unknown): { importedCount: number; skippedRows: Array<{ rowNumber: number; message: string }> } | null {
  if (typeof value !== "object" || value === null || !("importedCount" in value) || !("skippedRows" in value)) {
    return null;
  }
  const { importedCount, skippedRows } = value;
  if (
    typeof importedCount !== "number"
    || !Array.isArray(skippedRows)
    || !skippedRows.every((issue) => typeof issue === "object" && issue !== null
      && "rowNumber" in issue && typeof issue.rowNumber === "number"
      && "message" in issue && typeof issue.message === "string")
  ) {
    return null;
  }
  return { importedCount, skippedRows };
}
