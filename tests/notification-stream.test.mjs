import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function loadModule(file, mocks = {}, jsx = false) {
  const source = fs.readFileSync(path.join(root, file), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      jsx: jsx ? ts.JsxEmit.ReactJSX : undefined,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const loaded = { exports: {} };
  const localRequire = (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name);
  new Function("require", "module", "exports", output)(localRequire, loaded, loaded.exports);
  return loaded.exports;
}

function notification(id) {
  return {
    id,
    kind: "registration",
    attendeeName: "A Guest",
    eventId: "event-1",
    eventName: "Event",
    createdAt: "2030-01-01T12:00:00Z",
    seenAt: null,
  };
}

function response(notifications) {
  return Response.json({ notifications });
}

function harness(getNotifications) {
  const originalDocument = globalThis.document;
  const originalWindow = globalThis.window;
  const document = new EventTarget();
  document.visibilityState = "visible";
  const window = new EventTarget();
  const timers = new Map();
  let nextTimerId = 0;
  window.setInterval = (callback, delay) => {
    const id = ++nextTimerId;
    timers.set(id, { callback, delay });
    return id;
  };
  window.clearInterval = (id) => timers.delete(id);
  globalThis.document = document;
  globalThis.window = window;

  const effects = [];
  const states = [];
  const react = {
    ...require("react"),
    useEffect: (effect) => effects.push(effect),
    useRef: (value) => ({ current: value }),
    useState: (initial) => {
      const index = states.length;
      states.push(typeof initial === "function" ? initial() : initial);
      return [states[index], (value) => {
        states[index] = typeof value === "function" ? value(states[index]) : value;
      }];
    },
  };
  const { NotificationPopover } = loadModule("src/components/notification-popover.tsx", {
    react,
    "next/link": { default: () => null },
    "@/components/preferences-provider": { usePreferences: () => ({ locale: "en", t: (text) => text }) },
    "@/lib/api": { getNotifications, markNotificationsSeen: () => {} },
    "@/lib/notification-seen-state": {},
    "./notification-popover.css": {},
  }, true);
  NotificationPopover();
  const cleanup = effects[2]();
  return {
    document,
    window,
    timers,
    states,
    cleanup() {
      cleanup();
      globalThis.document = originalDocument;
      globalThis.window = originalWindow;
    },
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

test("legacy notification stream tells old clients to stop reconnecting", async () => {
  const { GET } = loadModule("src/app/api/notifications/stream/route.ts");
  const result = GET();
  assert.equal(result.status, 204);
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  assert.equal(await result.text(), "");
});

test("polls visible tabs, pauses while hidden, and refreshes the dashboard for new activity", async () => {
  const replies = [response([notification("a")]), response([notification("b"), notification("a")]), response([notification("b"), notification("a")])];
  let requests = 0;
  const h = harness(async () => {
    requests += 1;
    return replies.shift();
  });
  let activityEvents = 0;
  h.window.addEventListener("venuguestpass:activity", () => { activityEvents += 1; });

  try {
    await flush();
    assert.equal(requests, 1);
    assert.equal(activityEvents, 0);
    const timer = [...h.timers.values()][0];
    assert.equal(timer.delay, 15_000);
    timer.callback();
    await flush();
    assert.equal(requests, 2);
    assert.equal(activityEvents, 1);
    assert.equal(h.states[6], 1);

    h.document.visibilityState = "hidden";
    h.document.dispatchEvent(new Event("visibilitychange"));
    timer.callback();
    await flush();
    assert.equal(requests, 2);

    h.document.visibilityState = "visible";
    h.document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    assert.equal(requests, 3);
    assert.equal(activityEvents, 1);
  } finally {
    h.cleanup();
  }
  assert.equal(h.timers.size, 0);
});

test("an interrupted request is aborted and visibility restoration triggers a fresh request", async () => {
  let requests = 0;
  let firstSignal;
  const h = harness(({ signal }) => {
    requests += 1;
    if (requests > 1) return Promise.resolve(response([notification("a")]));
    firstSignal = signal;
    return new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    });
  });

  try {
    h.document.visibilityState = "hidden";
    h.document.dispatchEvent(new Event("visibilitychange"));
    assert.equal(firstSignal.aborted, true);
    h.document.visibilityState = "visible";
    h.document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    assert.equal(requests, 2);
    assert.equal(h.states[4], "");
    assert.equal(h.states[1][0].id, "a");
  } finally {
    h.cleanup();
  }
});

test("polling reports a request failure and recovers on the next attempt", async () => {
  let requests = 0;
  const h = harness(async () => {
    requests += 1;
    if (requests === 1) throw new Error("Network error");
    return response([notification("a")]);
  });

  try {
    await flush();
    assert.equal(h.states[4], "Could not load notifications.");
    [...h.timers.values()][0].callback();
    await flush();
    assert.equal(requests, 2);
    assert.equal(h.states[4], "");
    assert.equal(h.states[1][0].id, "a");
  } finally {
    h.cleanup();
  }
});
