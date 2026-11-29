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
  cancelError = null,
  updateCount = 1,
} = {}) {
  const calls = { permissions: [], cancellations: [], updates: [], order: [], revalidations: [] };
  const prisma = {
    subscription: {
      findUnique: async () => subscription,
      updateMany: async (input) => {
        calls.order.push("database");
        calls.updates.push(input);
        return { count: updateCount };
      },
    },
  };
  const mocks = {
    "next/cache": { revalidatePath: (path) => calls.revalidations.push(path) },
    "next/navigation": { redirect: () => { throw new Error("Unexpected redirect"); } },
    "@/lib/prisma": { getPrisma: () => prisma },
    "@/lib/workspace": {
      requireWorkspacePermission: async (permission) => {
        calls.permissions.push(permission);
        return { workspace: { id: "workspace-1" }, user: { id: "user-1" } };
      },
    },
    "@/lib/payment-provider": {
      cancelPaddleCheckoutTransaction: async (id) => {
        calls.order.push("paddle");
        calls.cancellations.push(id);
        if (cancelError) throw cancelError;
      },
    },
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

test("cancels the Paddle transaction before clearing the workspace's pending checkout", async () => {
  const { action, calls } = loadBillingAction();
  const result = await action({ status: "idle" }, confirmedFormData);

  assert.deepEqual(result, {
    status: "success",
    message: "Pending checkout canceled. You can now choose a different plan.",
  });
  assert.deepEqual(calls.permissions, ["billing.manage"]);
  assert.deepEqual(calls.cancellations, [transactionId]);
  assert.deepEqual(calls.order, ["paddle", "database"]);
  assert.deepEqual(calls.updates, [{
    where: {
      id: "subscription-1",
      workspaceId: "workspace-1",
      provider: "paddle",
      providerCheckoutId: transactionId,
    },
    data: { providerCheckoutId: null },
  }]);
  assert.deepEqual(calls.revalidations, ["/dashboard/billing"]);
});

test("keeps the checkout pending when Paddle cancellation fails", async () => {
  const { action, calls } = loadBillingAction({ cancelError: new Error("Paddle rejected cancellation.") });
  const originalError = console.error;
  console.error = () => {};
  let result;
  try {
    result = await action({ status: "idle" }, confirmedFormData);
  } finally {
    console.error = originalError;
  }

  assert.deepEqual(result, {
    status: "error",
    message: "Paddle could not cancel the pending checkout. It may have completed; refresh billing and try again.",
  });
  assert.deepEqual(calls.cancellations, [transactionId]);
  assert.deepEqual(calls.updates, []);
});

test("does not cancel transactions that are not the workspace's pending Paddle checkout", async () => {
  for (const subscription of [
    null,
    { id: "subscription-1", provider: "stripe", providerCheckoutId: transactionId },
    { id: "subscription-1", provider: "paddle", providerCheckoutId: "invalid" },
  ]) {
    const { action, calls } = loadBillingAction({ subscription });
    const result = await action({ status: "idle" }, confirmedFormData);
    assert.equal(result.status, "error");
    assert.deepEqual(calls.cancellations, []);
    assert.deepEqual(calls.updates, []);
  }
});
