import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const source = fs.readFileSync(path.join(root, "src/app/dashboard/billing/page.tsx"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

async function renderBilling(subscription) {
  const plan = {
    id: "free", code: "FREE", name: "Free", monthlyPriceCents: 0,
    yearlyPriceCents: 0, activeEventLimit: 1, attendeePerEventLimit: 100, features: [],
  };
  const prisma = {
    event: { count: async () => 0 },
    plan: { findMany: async () => [plan] },
    subscription: { findUnique: async () => subscription && { ...subscription, plan, planId: plan.id, invoices: [], paymentMethods: [] } },
  };
  const icon = () => React.createElement("svg");
  const mocks = {
    "next/link": { __esModule: true, default: ({ href, children }) => React.createElement("a", { href }, children) },
    "lucide-react": Object.fromEntries(["ArrowRight", "Check", "CreditCard", "ExternalLink", "Gift", "ReceiptText", "ShieldCheck", "Sparkles"].map((name) => [name, icon])),
    "@/lib/prisma": { getPrisma: () => prisma },
    "@/lib/workspace": { requireWorkspaceSection: async () => ({ workspace: { id: "workspace-1" } }) },
    "@/lib/preferences": { getPreferences: async () => ({ locale: "en" }) },
    "@/lib/localization": { localizeNode: (node) => node },
    "@/lib/plan-features": { getPlanFeatureLabels: () => [] },
    "@/lib/payment-provider": { getPaddleBillingPeriodFromDates: () => null, getPaddleCheckoutConfig: () => null, isPaddleSubscriptionId: () => false },
    "@/components/plan-pricing-period": {
      PlanPrice: () => null,
      PlanPricingPeriod: ({ header, children }) => React.createElement(React.Fragment, null, header, children),
    },
    "@/lib/currency-format": { formatCurrencyMinorUnits: () => "$0" },
    "@/components/animated-metric": { AnimatedMetric: ({ value }) => value },
    "./plan-checkout-form": { PlanCheckoutForm: () => null },
    "./paddle-plan-upgrade-form": { PaddlePlanUpgradeForm: () => null },
    "./paddle-pending-checkout-control": {
      PaddlePendingCheckoutControl: () => React.createElement("button", null, "Cancel pending checkout"),
    },
    "./paddle-subscription-renewal-control": { PaddleSubscriptionRenewalControl: () => null },
    "./billing.css": {},
  };
  const loaded = { exports: {} };
  const localRequire = (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name);
  new Function("require", "module", "exports", output)(localRequire, loaded, loaded.exports);
  return renderToStaticMarkup(await loaded.exports.default({ searchParams: Promise.resolve({}) }));
}

test("pending Paddle checkout can be resumed below the plans", async () => {
  const transactionId = "txn_0123456789abcdefghijklmnop";
  const html = await renderBilling({ provider: "paddle", providerCheckoutId: transactionId, status: "ACTIVE" });
  assert.match(html, /This checkout is still pending/);
  assert.match(html, /If you have already paid, wait for Paddle/);
  assert.match(html, new RegExp(`href="/paddle-checkout\\?transaction_id=${transactionId}"[^>]*>Resume pending checkout`));
  assert.match(html, /Cancel pending checkout/);
  assert.ok(html.indexOf("Resume pending checkout") > html.indexOf("plan-options-grid"));
  assert.ok(html.indexOf("Cancel pending checkout") > html.indexOf("plan-options-grid"));
});

test("checkout link is not shown for other providers, cleared checkouts, or invalid transaction IDs", async () => {
  for (const subscription of [
    null,
    { provider: "paddle", providerCheckoutId: null, status: "ACTIVE" },
    { provider: "other", providerCheckoutId: "txn_0123456789abcdefghijklmnop", status: "ACTIVE" },
  ]) {
    assert.doesNotMatch(await renderBilling(subscription), /Resume pending checkout|This checkout is still pending/);
  }
  const invalid = await renderBilling({ provider: "paddle", providerCheckoutId: "invalid", status: "ACTIVE" });
  assert.doesNotMatch(invalid, /Resume pending checkout/);
  assert.match(invalid, /checkout link is unavailable.*contact support/);
});
