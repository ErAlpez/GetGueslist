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

function loadWorker({ cancel } = {}) {
  const statuses = {
    PENDING: "PENDING",
    PROCESSING: "PROCESSING",
    COMPLETED: "COMPLETED",
    FAILED: "FAILED",
  };
  const types = {
    GUEST_CSV_IMPORT: "GUEST_CSV_IMPORT",
    EVENT_INVITATIONS: "EVENT_INVITATIONS",
    ATTENDEE_EXPORT: "ATTENDEE_EXPORT",
    PADDLE_CHECKOUT_CANCELLATION: "PADDLE_CHECKOUT_CANCELLATION",
  };
  const job = {
    id: "job-1",
    workspaceId: "workspace-1",
    createdById: "user-1",
    type: types.PADDLE_CHECKOUT_CANCELLATION,
    status: statuses.PENDING,
    payload: { transactionId },
    result: null,
    error: null,
    progress: 0,
    processedItems: 0,
    attempts: 0,
    lockedAt: null,
  };
  const subscription = {
    id: "subscription-1",
    provider: "paddle",
    providerCheckoutId: transactionId,
  };
  const revalidated = [];
  const afterCallbacks = [];
  const prisma = {
    backgroundJob: {
      count: async () => 0,
      create: async () => ({ id: "job-1" }),
      findFirst: async () => job.status === statuses.PENDING ? job : null,
      findMany: async () => [],
      findUnique: async () => job,
      update: async ({ data }) => Object.assign(job, data),
      updateMany: async ({ where, data }) => {
        if (where.id !== job.id) return { count: 0 };
        if (where.status !== job.status) return { count: 0 };
        Object.assign(job, data);
        return { count: 1 };
      },
    },
    subscription: {
      findUnique: async () => subscription,
      updateMany: async ({ where, data }) => {
        if (
          where.id !== subscription.id ||
          where.workspaceId !== "workspace-1" ||
          where.providerCheckoutId !== subscription.providerCheckoutId
        ) return { count: 0 };
        Object.assign(subscription, data);
        return { count: 1 };
      },
    },
    $transaction: async (callback) => callback(prisma),
  };
  class PrismaClientKnownRequestError extends Error {}
  const mocks = {
    "server-only": {},
    "node:crypto": { randomUUID: () => "uuid" },
    "@prisma/client": {
      AttendeeCategory: { GENERAL: "GENERAL", VIP: "VIP" },
      BackgroundJobStatus: statuses,
      BackgroundJobType: types,
      Prisma: {
        JsonNull: null,
        TransactionIsolationLevel: { Serializable: "Serializable" },
        PrismaClientKnownRequestError,
      },
    },
    "next/cache": { revalidatePath: (route) => revalidated.push(route) },
    "next/server": { after: (callback) => afterCallbacks.push(callback) },
    "@/lib/email": { sendAuthEmail: async () => {} },
    "@/lib/date-range": { exclusiveDateEnd: () => null, parseDateParam: () => null },
    "@/lib/attendee-categories": { attendeeCategories: ["GENERAL", "VIP"] },
    "@/lib/tickets": { createTicketToken: () => "", hashTicketToken: () => "" },
    "@/lib/prisma": { getPrisma: () => prisma },
    "@/lib/background-job-batches": { getBackgroundJobBatchEnd: () => 0 },
    "@/lib/supabase-storage": {
      uploadSupabaseObject: async () => {},
      deleteSupabaseObject: async () => {},
      downloadSupabaseObject: async () => new Uint8Array(),
    },
    "@/lib/payment-provider": { cancelPaddleCheckoutTransaction: cancel },
  };
  const source = fs.readFileSync(path.join(root, "src/lib/background-jobs.ts"), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const loaded = { exports: {} };
  const localRequire = (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name);
  new Function("require", "module", "exports", output)(localRequire, loaded, loaded.exports);
  return {
    worker: loaded.exports.runBackgroundJobWorker,
    enqueueInvitations: loaded.exports.enqueueEventInvitations,
    job,
    subscription,
    revalidated,
    afterCallbacks,
  };
}

test("background worker kickoff uses the configured public app URL", async () => {
  const { enqueueInvitations, afterCallbacks } = loadWorker();
  const env = {
    CRON_SECRET: process.env.CRON_SECRET,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    VERCEL_URL: process.env.VERCEL_URL,
    NODE_ENV: process.env.NODE_ENV,
  };
  const originalFetch = globalThis.fetch;
  let requestedUrl;

  try {
    process.env.CRON_SECRET = "a".repeat(32);
    process.env.NEXT_PUBLIC_APP_URL = "https://events.example";
    process.env.BETTER_AUTH_URL = "https://auth.example";
    process.env.VERCEL_URL = "deployment-id.vercel.app";
    process.env.NODE_ENV = "production";
    globalThis.fetch = async (url) => {
      requestedUrl = String(url);
      return { ok: true, text: async () => "" };
    };

    await enqueueInvitations("workspace-1", "user-1", {
      eventId: "event-1",
      recipients: ["guest@example.com"],
      subject: "You're invited",
      message: "",
    });
    await afterCallbacks[0]();

    assert.equal(requestedUrl, "https://events.example/api/cron/background-jobs");
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("keeps the checkout pending until the background Paddle cancellation succeeds", async () => {
  let markStarted;
  let finishCancellation;
  const started = new Promise((resolve) => { markStarted = resolve; });
  const cancellation = new Promise((resolve) => { finishCancellation = resolve; });
  const { worker, job, subscription, revalidated } = loadWorker({
    cancel: async (id) => {
      assert.equal(id, transactionId);
      markStarted();
      await cancellation;
    },
  });

  const running = worker();
  await started;
  assert.equal(job.status, "PROCESSING");
  assert.equal(subscription.providerCheckoutId, transactionId);

  finishCancellation();
  const result = await running;

  assert.deepEqual(result, { processed: 1, hasPending: false });
  assert.equal(job.status, "COMPLETED");
  assert.equal(subscription.providerCheckoutId, null);
  assert.deepEqual(revalidated, ["/dashboard/billing"]);
});

test("keeps the checkout pending and marks the job failed when Paddle rejects cancellation", async () => {
  const { worker, job, subscription } = loadWorker({
    cancel: async () => { throw new Error("Paddle rejected cancellation."); },
  });

  const originalError = console.error;
  console.error = () => {};
  try {
    await worker();
  } finally {
    console.error = originalError;
  }

  assert.equal(job.status, "FAILED");
  assert.match(job.error, /It may have completed/);
  assert.doesNotMatch(job.error, /Paddle rejected cancellation/);
  assert.equal(subscription.providerCheckoutId, transactionId);
});
