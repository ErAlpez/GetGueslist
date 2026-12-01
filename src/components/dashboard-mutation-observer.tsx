"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { showToast, updateToast } from "@/components/toast-provider";
import { postDashboardMutation } from "@/components/dashboard-mutation-request";
import { clearOfflineCheckInQueue } from "@/lib/offline-checkin";
import { clearOfflineVenuGuestPassData } from "@/lib/offline-venuguestpass";

const successMessages: Record<string, string> = {
  "attendee-register": "Guest added and ticket created.",
  "billing-cancel-checkout": "Pending checkout canceled.",
  "billing-cancel-renewal": "Subscription cancellation scheduled.",
  "billing-checkout": "Opening checkout...",
  "billing-upgrade": "Plan upgraded.",
  "demo-plan": "Demo plan changed.",
  "demo-role": "Demo role changed.",
  "event-archive": "Event archived.",
  "event-attachment-delete": "Attachment deleted.",
  "event-attachment-upload": "Attachment uploaded.",
  "event-checkpoint-create": "Checkpoint added.",
  "event-checkpoint-delete": "Checkpoint deleted.",
  "event-checkpoint-update": "Checkpoint saved.",
  "event-create": "Event saved.",
  "event-delete": "Event deleted.",
  "event-duplicate": "Event duplicated.",
  "event-invitations": "Invitations queued.",
  "event-logo": "Event logo saved.",
  "event-module": "Event module saved.",
  "event-publish": "Event published.",
  "event-registration-form": "Registration form saved.",
  "event-unpublish": "Event unpublished.",
  "feedback-submit": "Feedback submitted.",
  "health-refresh": "System health refreshed.",
  "plan-review-moderate": "Review updated.",
  "plan-save": "Plan saved.",
  "plan-workspace-update": "Workspace plan updated.",
  "raffle-draw": "Raffle winner selected.",
  "raffle-reset": "Raffle reset.",
  "workspace-file-delete": "File deleted.",
  "workspace-file-upload": "File uploaded.",
  "workspace-switch": "Workspace changed.",
};

function getResultMessage(result: unknown) {
  if (typeof result !== "object" || result === null) return null;
  if ("error" in result && typeof result.error === "string") return { kind: "error" as const, message: result.error };
  if ("status" in result && result.status === "error") {
    return {
      kind: "error" as const,
      message: "message" in result && typeof result.message === "string" ? result.message : "Could not complete the action.",
    };
  }
  if ("success" in result && result.success === false) {
    return {
      kind: "error" as const,
      message: "error" in result && typeof result.error === "string" ? result.error : "Could not complete the action.",
    };
  }
  if ("success" in result && typeof result.success === "string") {
    return { kind: "success" as const, message: result.success };
  }
  if ("status" in result && result.status === "success" && "message" in result && typeof result.message === "string") {
    return { kind: "success" as const, message: result.message };
  }
  return null;
}

function successMessage(operation: string, result: unknown) {
  if (typeof result === "object" && result !== null && "jobId" in result) {
    return "Background job started.";
  }
  return successMessages[operation] ?? "Completed.";
}

export function DashboardMutationObserver() {
  const router = useRouter();

  useEffect(() => {
    const onSubmit = async (event: SubmitEvent) => {
      if (!(event.target instanceof HTMLFormElement)) return;
      const form = event.target;
      const operation = form.dataset.dashboardAction;
      if (!operation) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      if (form.dataset.mutationPending === "true") return;
      form.dataset.mutationPending = "true";
      form.setAttribute("aria-busy", "true");
      const controls = [...form.querySelectorAll<HTMLButtonElement | HTMLInputElement>(
        "button[type='submit'], input[type='submit']",
      )];
      const disabledStates = controls.map((control) => control.disabled);
      controls.forEach((control) => {
        control.disabled = true;
        control.setAttribute("aria-busy", "true");
      });

      const loadingMessage = form.dataset.loadingMessage || "Working...";
      const toastId = showToast(loadingMessage, "loading", { deduplicate: false });
      const formData = new FormData(form, event.submitter instanceof HTMLElement ? event.submitter : undefined);
      const eventId = form.dataset.eventId;
      const expectedUpdatedAt = form.dataset.expectedUpdatedAt;
      if (eventId) formData.set("_eventId", eventId);
      if (expectedUpdatedAt) formData.set("_expectedUpdatedAt", expectedUpdatedAt);

      try {
        const payload = await postDashboardMutation(operation, formData);
        if (typeof payload !== "object" || payload === null) throw new Error("The server returned an invalid response.");

        if ("redirectTo" in payload && typeof payload.redirectTo === "string") {
          const target = new URL(payload.redirectTo, window.location.origin);
          if (target.origin !== window.location.origin && (operation !== "billing-checkout" || target.protocol !== "https:")) {
            updateToast(toastId, "The requested destination was not accepted.", "error");
            return;
          }
          updateToast(
            toastId,
            successMessage(operation, "result" in payload ? payload.result : null),
            "success",
          );
          if (target.origin === window.location.origin) {
            if (operation === "workspace-switch") {
              try {
                clearOfflineCheckInQueue();
              } catch (error) {
                console.error("Offline check-in data could not be cleared during workspace switch.", error);
              }
              try {
                clearOfflineVenuGuestPassData();
              } catch (error) {
                console.error("Offline guest data could not be cleared during workspace switch.", error);
              }
              window.location.replace(target.href);
              return;
            }
            const destination = `${target.pathname}${target.search}${target.hash}`;
            const currentLocation = `${window.location.pathname}${window.location.search}${window.location.hash}`;
            if (destination === currentLocation) router.refresh();
            else router.push(destination);
          } else {
            window.location.assign(target.href);
          }
          return;
        }

        const result = "result" in payload ? payload.result : null;
        const feedback = getResultMessage(result);
        if (feedback?.kind === "error") {
          updateToast(toastId, feedback.message, "error");
          return;
        }
        updateToast(toastId, feedback?.message ?? successMessage(operation, result), "success");

        if (typeof result === "object" && result !== null && "jobId" in result) {
          return;
        }
        router.refresh();
      } catch (error) {
        updateToast(
          toastId,
          error instanceof Error ? error.message : "Could not complete the action. Check your connection and try again.",
          "error",
        );
      } finally {
        delete form.dataset.mutationPending;
        form.removeAttribute("aria-busy");
        controls.forEach((control, index) => {
          control.disabled = disabledStates[index] ?? false;
          control.removeAttribute("aria-busy");
        });
      }
    };

    document.addEventListener("submit", onSubmit, true);
    return () => document.removeEventListener("submit", onSubmit, true);
  }, [router]);

  return null;
}
