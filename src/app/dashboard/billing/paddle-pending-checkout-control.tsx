"use client";

import { useActionState, useState } from "react";
import { useActionToastFeedback } from "@/components/toast-provider";
import {
  cancelPendingPaddleCheckoutAction,
  type PaddleRenewalActionState,
} from "./actions";

const initialState: PaddleRenewalActionState = { status: "idle" };

export function PaddlePendingCheckoutControl() {
  const [state, action, pending] = useActionState(cancelPendingPaddleCheckoutAction, initialState);
  useActionToastFeedback(pending, state, {
    loading: "Canceling pending checkout...",
    success: "Pending checkout canceled. You can now choose a different plan.",
    error: "Paddle could not cancel the pending checkout.",
  });
  const [confirming, setConfirming] = useState(false);

  return (
    <div aria-busy={pending} className="billing-pending-checkout-control">
      {state.status === "error" && state.message && (
        <p className="billing-pending-checkout-error" role="alert">{state.message}</p>
      )}
      {pending && (
        <p className="billing-pending-checkout-progress" role="status">
          Cancellation is processing with Paddle. This checkout remains pending until Paddle confirms cancellation.
        </p>
      )}
      {!confirming ? (
        <button
          className="billing-pending-checkout-cancel"
          disabled={pending}
          onClick={() => setConfirming(true)}
          type="button"
        >
          Cancel pending checkout
        </button>
      ) : (
        <form action={action} className="billing-pending-checkout-confirmation" data-toast-managed="true">
          <input name="confirmPendingCheckoutCancellation" type="hidden" value="yes" />
          <p>Cancel this checkout to choose another plan. Paddle will stop accepting payment for this transaction.</p>
          <div className="billing-pending-checkout-actions">
            <button className="billing-pending-checkout-confirm" disabled={pending} type="submit">
              {pending ? "Canceling checkout…" : "Confirm cancellation"}
            </button>
            <button
              className="billing-pending-checkout-keep"
              disabled={pending}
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
