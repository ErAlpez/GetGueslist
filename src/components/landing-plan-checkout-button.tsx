"use client";

import { ArrowRight } from "lucide-react";
import { LandingAuthTrigger } from "@/components/landing-auth-modal";
import { useBillingPeriod } from "@/components/plan-pricing-period";
import type { PaddlePlanCode } from "@/lib/paddle-pricing";

export function LandingPlanCheckoutButton({
  planCode,
  planName,
}: {
  planCode: PaddlePlanCode;
  planName: string;
}) {
  const billingPeriod = useBillingPeriod();
  const search = new URLSearchParams({ plan: planCode, billingPeriod });

  return (
    <LandingAuthTrigger
      callbackURL={`/dashboard/billing?${search.toString()}`}
      className="button button-dark pricing-cta pricing-plan-cta"
      mode="sign-up"
    >
      Subscribe to {planName} <ArrowRight size={15} />
    </LandingAuthTrigger>
  );
}
