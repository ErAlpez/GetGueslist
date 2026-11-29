"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { beginBackgroundJobToast, watchBackgroundJob } from "@/components/background-job-toast";
import { updateToast } from "@/components/toast-provider";
import { cancelPendingPaddleCheckoutAction } from "./actions";

export function PaddlePendingCheckoutControl() {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [error, setError] = useState("");

  const submitCancellation = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (canceling) return;

    const formData = new FormData(event.currentTarget);
    const toastId = beginBackgroundJobToast("Canceling pending checkout...");
    setError("");
    setCanceling(true);

    void (async () => {
      try {
        const queued = await cancelPendingPaddleCheckoutAction(formData);
        if (queued.error) {
          setError(queued.error);
          updateToast(toastId, queued.error, "error");
          return;
        }
        if (!queued.jobId) throw new Error("Could not queue the pending checkout cancellation.");

        const completed = await watchBackgroundJob(
          queued.jobId,
          toastId,
          () => "Pending checkout canceled. You can now choose a different plan.",
        );
        if (window.location.pathname === "/dashboard/billing") router.refresh();
        if (completed.status === "FAILED") {
          setError(completed.error ?? "Paddle could not cancel the pending checkout.");
          return;
        }

        setConfirming(false);
      } catch (caught) {
        const message = caught instanceof Error
          ? caught.message
          : "Could not cancel the pending checkout.";
        setError(message);
        updateToast(toastId, message, "error");
      } finally {
        setCanceling(false);
      }
    })();
  };

  return (
    <div aria-busy={canceling} className="billing-pending-checkout-control">
      {error && <p className="billing-pending-checkout-error" role="alert">{error}</p>}
      {canceling && (
        <p className="billing-pending-checkout-progress" role="status">
          Cancellation is processing in the background. This checkout remains pending until Paddle confirms cancellation.
        </p>
      )}
      {!confirming ? (
        <button
          className="billing-pending-checkout-cancel"
          disabled={canceling}
          onClick={() => setConfirming(true)}
          type="button"
        >
          Cancel pending checkout
        </button>
      ) : (
        <form
          className="billing-pending-checkout-confirmation"
          data-toast-managed="true"
          onSubmit={submitCancellation}
        >
          <input name="confirmPendingCheckoutCancellation" type="hidden" value="yes" />
          <p>Cancel this checkout to choose another plan. Paddle will stop accepting payment for this transaction.</p>
          <div className="billing-pending-checkout-actions">
            <button className="billing-pending-checkout-confirm" disabled={canceling} type="submit">
              {canceling ? "Canceling checkout…" : "Confirm cancellation"}
            </button>
            <button
              className="billing-pending-checkout-keep"
              disabled={canceling}
              onClick={() => setConfirming(false)}
              type="button"
            >
              Keep checkout
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
