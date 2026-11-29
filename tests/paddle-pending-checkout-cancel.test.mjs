import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const transactionId = "txn_0123456789abcdefghijklmnop";

function loadBillingAction({
  subscription = { id: "subscription-1", provider: "paddle", providerCheckoutId: transactionId },
  enqueueError = null,
} = {}) {
  const calls = { permissions: [], enqueued: [] };
  const prisma = {
    subscription: {
      findUnique: async () => subscription,
    },
  };
  const mocks = {
    "next/navigation": { redirect: () => { throw new Error("Unexpected redirect"); } },
    "@/lib/prisma": { getPrisma: () => prisma },
    "@/lib/workspace": {
      requireWorkspacePermission: async (permission) => {
        calls.permissions.push(permission);
        return { workspace: { id: "workspace-1" }, user: { id: "user-1" } };
      },
    },
    "@/lib/background-jobs": {
      enqueuePaddleCheckoutCancellation: async (...args) => {
        calls.enqueued.push(args);
        if (enqueueError) throw enqueueError;
        return { id: "job-1" };
      },
    },
    "@/lib/payment-provider": {},
    "next/cache": { revalidatePath: () => {} },
  };
  const source = fs.readFileSync(path.join(root, "src/app/dashboard/billing/actions.ts"), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const loaded = { exports: {} };
  const localRequire = (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name);
  new Function("require", "module", "exports", output)(localRequire, loaded, loaded.exports);
  return { action: loaded.exports.cancelPendingPaddleCheckoutAction, calls };
}

const confirmedFormData = {
  get: (name) => name === "confirmPendingCheckoutCancellation" ? "yes" : null,
};

test("queues cancellation for the workspace's pending Paddle transaction", async () => {
  const { action, calls } = loadBillingAction();
  const result = await action(confirmedFormData);

  assert.deepEqual(result, { jobId: "job-1" });
  assert.deepEqual(calls.permissions, ["billing.manage"]);
  assert.deepEqual(calls.enqueued, [["workspace-1", "user-1", transactionId]]);
});

test("reports queueing failures without changing the pending checkout", async () => {
  const { action, calls } = loadBillingAction({ enqueueError: new Error("Background job processing is not configured.") });
  const originalError = console.error;
  console.error = () => {};
  let result;
  try {
    result = await action(confirmedFormData);
  } finally {
    console.error = originalError;
  }

  assert.deepEqual(result, { error: "Could not start cancellation. Refresh billing and try again." });
  assert.deepEqual(calls.enqueued, [["workspace-1", "user-1", transactionId]]);
});

test("does not cancel transactions that are not the workspace's pending Paddle checkout", async () => {
  for (const subscription of [
    null,
    { id: "subscription-1", provider: "stripe", providerCheckoutId: transactionId },
    { id: "subscription-1", provider: "paddle", providerCheckoutId: "invalid" },
  ]) {
    const { action, calls } = loadBillingAction({ subscription });
    const result = await action(confirmedFormData);
    assert.ok(result.error);
    assert.deepEqual(calls.enqueued, []);
  }
});
