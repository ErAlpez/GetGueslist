import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const api = require("../src/lib/api.ts");

function loadTypeScript(file, mocks = {}) {
  const source = fs.readFileSync(path.join(root, file), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", output)(
    (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name),
    loaded,
    loaded.exports,
  );
  return loaded.exports;
}

test("check-in network retries reuse the same idempotency key", async () => {
  const originalFetch = globalThis.fetch;
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const originalTimeout = AbortSignal.timeout;
  const bodies = [];
  const timeoutValues = [];
  let fetchCount = 0;
  let retryCount = 0;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true } });
  AbortSignal.timeout = (milliseconds) => {
    timeoutValues.push(milliseconds);
    return originalTimeout(60_000);
  };
  globalThis.fetch = async (_path, init) => {
    bodies.push(JSON.parse(init.body));
    fetchCount += 1;
    return fetchCount === 1
      ? Response.json({ result: "pending" }, { status: 503 })
      : Response.json({ result: "checked_in" });
  };

  try {
    const request = { eventId: "event-1", token: "ticket-token", idempotencyKey: "request-key" };
    const response = await api.validateCheckInWithRetry(request, () => { retryCount += 1; });

    assert.equal(response.status, 200);
    assert.equal(fetchCount, 2);
    assert.equal(retryCount, 1);
    assert.deepEqual(timeoutValues, [28_000, 28_000]);
    assert.deepEqual(bodies, [request, request]);
  } finally {
    globalThis.fetch = originalFetch;
    AbortSignal.timeout = originalTimeout;
    if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
    else delete globalThis.navigator;
  }
});

test("offline scans remain pending after an unconfirmed response and resolve with the same key", async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const originalCustomEvent = globalThis.CustomEvent;
  const storage = new Map();
  const requests = [];
  let attempt = 0;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
      },
      dispatchEvent: () => true,
    },
  });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true } });
  if (!globalThis.CustomEvent) {
    globalThis.CustomEvent = class CustomEvent extends Event {};
  }

  const originalSync = api.syncOfflineCheckIn;
  api.syncOfflineCheckIn = async (body) => {
    requests.push(body);
    attempt += 1;
    return attempt === 1
      ? Response.json({ result: "pending" }, { status: 503 })
      : Response.json({ result: "checked_in" });
  };

  try {
    const offline = require("../src/lib/offline-checkin.ts");
    const entry = {
      queueId: "queue-1",
      idempotencyKey: "stable-key",
      ownerKey: "workspace-1",
      eventId: "event-1",
      token: "ticket-token",
      deviceId: "device-1",
      queuedAt: new Date().toISOString(),
    };
    offline.queueOfflineCheckIn(entry);

    const unresolved = await offline.syncOfflineCheckIns("workspace-1", "event-1", "device-1");
    assert.equal(unresolved.pending, 1);
    assert.equal(offline.readOfflineQueue("workspace-1", "event-1")[0].status, "pending");

    const confirmed = await offline.syncOfflineCheckIns("workspace-1", "event-1", "device-1");
    const saved = offline.readOfflineQueue("workspace-1", "event-1")[0];
    assert.equal(confirmed.confirmed, 1);
    assert.equal(saved.status, "confirmed");
    assert.equal(saved.token, "");
    assert.deepEqual(requests.map(({ idempotencyKey }) => idempotencyKey), ["stable-key", "stable-key"]);
  } finally {
    api.syncOfflineCheckIn = originalSync;
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else delete globalThis.window;
    if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
    else delete globalThis.navigator;
    if (originalCustomEvent) globalThis.CustomEvent = originalCustomEvent;
    else delete globalThis.CustomEvent;
  }
});

test("check-in retries replay the server receipt without duplicating attendance or certificate work", async () => {
  const checkinAt = new Date("2026-11-30T12:00:00.000Z");
  let ticketStatus = "ACTIVE";
  let receipt = null;
  let attendanceCount = 0;
  let certificateQueueCount = 0;
  let certificateStatusReads = 0;
  let transactionOptions;
  const attendee = { firstName: "Ada", lastName: "Lovelace" };
  const prisma = {
    checkinRequest: {
      findUnique: async () => receipt,
    },
    automatedEmailDelivery: {
      findUnique: async () => {
        certificateStatusReads += 1;
        return { status: "PENDING" };
      },
    },
    $transaction: async (callback, options) => {
      transactionOptions = options;
      return callback({
        checkinRequest: {
          findUnique: async () => receipt,
          create: async ({ data }) => { receipt = data; return data; },
          delete: async () => { receipt = null; },
        },
        eventRegistration: {
          findFirst: async () => ({ attendee }),
        },
        ticket: {
          findUnique: async () => ({
            id: "ticket-1",
            tokenHash: "hashed-ticket",
            status: ticketStatus,
            expiresAt: null,
            registrationId: "registration-1",
            registration: {
              attendee: { ...attendee, email: "ada@example.test" },
              event: {
                id: "event-1",
                workspaceId: "workspace-1",
                name: "Test Event",
                startsAt: checkinAt,
                endsAt: checkinAt,
                timezone: "UTC",
                status: "ONGOING",
                archivedAt: null,
              },
            },
          }),
          updateMany: async () => {
            if (ticketStatus !== "ACTIVE") return { count: 0 };
            ticketStatus = "USED";
            return { count: 1 };
          },
        },
        attendanceLog: {
          create: async () => {
            attendanceCount += 1;
            return { createdAt: checkinAt };
          },
          findFirst: async () => ({ createdAt: checkinAt }),
        },
        checkinDevice: { upsert: async () => undefined },
        activityLog: { create: async () => undefined },
        automatedEmailDelivery: {
          create: async () => { certificateQueueCount += 1; },
        },
      });
    },
  };
  const route = loadTypeScript("src/app/api/check-in/validate/route.ts", {
    "@prisma/client": {
      Prisma: { PrismaClientKnownRequestError: class PrismaClientKnownRequestError extends Error {} },
    },
    "@/lib/prisma": { getPrisma: () => prisma },
    "@/lib/workspace": {
      getWorkspaceContext: async () => ({
        membership: { role: "OWNER" },
        workspace: { id: "workspace-1" },
        user: { id: "user-1" },
      }),
    },
    "@/lib/workspace-roles": { workspaceRoleHasPermission: () => true },
    "@/lib/tickets": {
      getTicketIdFromToken: () => "ticket-1",
      hashTicketToken: () => "hashed-ticket",
      verifyTicketToken: () => true,
    },
    "@/lib/mobile-checkin": {
      getMobileCheckinAccess: async () => null,
      hasMobileCheckinCookie: async () => false,
    },
  });
  const post = () => route.POST(new Request("https://app.example/api/check-in/validate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      eventId: "event-1",
      token: "ticket-token",
      idempotencyKey: "123e4567-e89b-42d3-a456-426614174000",
    }),
  }));

  const first = await post();
  const firstPayload = await first.json();
  const retry = await post();
  const retryPayload = await retry.json();

  assert.equal(first.status, 200);
  assert.equal(retry.status, 200);
  assert.equal(firstPayload.checkedInAt, checkinAt.toISOString());
  assert.equal(retryPayload.checkedInAt, checkinAt.toISOString());
  assert.equal(firstPayload.certificateEmailStatus, "queued");
  assert.equal(certificateStatusReads, 1);
  assert.equal(attendanceCount, 1);
  assert.equal(certificateQueueCount, 1);
  assert.deepEqual(transactionOptions, { maxWait: 10_000, timeout: 15_000 });
  assert.equal(route.maxDuration, 30);
});

test("raffle retries with the same idempotency key replay the persisted winner", async () => {
  const requests = new Map();
  const registrations = [
    { id: "registration-1", attendee: { firstName: "Ada", lastName: "Lovelace" } },
    { id: "registration-2", attendee: { firstName: "Grace", lastName: "Hopper" } },
  ];
  let candidateQueries = 0;
  const prisma = {
    $transaction: async (callback) => callback({
      event: { findFirst: async () => ({ id: "event-1" }) },
      raffleDrawRequest: {
        findUnique: async ({ where }) => requests.get(where.eventId_idempotencyKey.idempotencyKey) ?? null,
        create: async ({ data }) => {
          requests.set(data.idempotencyKey, data);
          return data;
        },
      },
      eventRegistration: {
        findMany: async () => {
          candidateQueries += 1;
          return registrations;
        },
        findUnique: async ({ where }) => {
          const winner = registrations.find(({ id }) => id === where.id);
          return winner ? { attendee: winner.attendee } : null;
        },
      },
      raffleDraw: { create: async () => ({ createdAt: new Date("2026-11-30T12:00:00.000Z") }) },
    }),
  };
  const actions = loadTypeScript("src/app/dashboard/events/[eventId]/raffle/actions.ts", {
    "@prisma/client": {
      Prisma: {
        TransactionIsolationLevel: { Serializable: "Serializable" },
        PrismaClientKnownRequestError: class PrismaClientKnownRequestError extends Error {},
      },
    },
    "@/lib/prisma": { getPrisma: () => prisma },
    "@/lib/workspace": {
      getWorkspaceContext: async () => ({
        membership: { role: "OWNER" },
        workspace: { id: "workspace-1" },
        user: { id: "user-1" },
      }),
    },
    "@/lib/workspace-roles": { workspaceRoleHasPermission: () => true },
    "next/cache": { revalidatePath: () => undefined },
  });

  const key = "123e4567-e89b-42d3-a456-426614174000";
  const first = await actions.drawRaffleWinnerAction("event-1", key);
  const retry = await actions.drawRaffleWinnerAction("event-1", key);

  assert.equal(first.success, true);
  assert.deepEqual(retry, first);
  assert.equal(candidateQueries, 1);
});
