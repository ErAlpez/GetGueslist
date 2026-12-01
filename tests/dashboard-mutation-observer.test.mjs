import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function loadObserver({ postMutation, toastEvents, routerEvents, offlineEvents = [] }) {
  let effect;
  const modules = {
    react: { useEffect: (callback) => { effect = callback; } },
    "next/navigation": {
      useRouter: () => ({
        push: (url) => routerEvents.push(["push", url]),
        refresh: () => routerEvents.push(["refresh"]),
      }),
    },
    "@/components/toast-provider": {
      showToast: (...args) => {
        toastEvents.push(["show", ...args]);
        return "toast-id";
      },
      updateToast: (...args) => toastEvents.push(["update", ...args]),
    },
    "@/components/dashboard-mutation-request": { postDashboardMutation: postMutation },
    "@/lib/offline-checkin": {
      clearOfflineCheckInQueue: () => offlineEvents.push("check-in"),
    },
    "@/lib/offline-venuguestpass": {
      clearOfflineVenuGuestPassData: () => offlineEvents.push("guest"),
    },
  };
  const source = fs.readFileSync(path.join(root, "src/components/dashboard-mutation-observer.tsx"), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loaded = { exports: {} };
  new Function(
    "require",
    "module",
    "exports",
    output,
  )((name) => {
    if (!Object.hasOwn(modules, name)) throw new Error(`Unexpected dependency: ${name}`);
    return modules[name];
  }, loaded, loaded.exports);
  return { DashboardMutationObserver: loaded.exports.DashboardMutationObserver, getEffect: () => effect };
}

test("Dashboard mutation observer intercepts form submission without blocking navigation", async () => {
  const originalGlobals = {
    document: globalThis.document,
    window: globalThis.window,
    FormData: globalThis.FormData,
    HTMLFormElement: globalThis.HTMLFormElement,
    HTMLElement: globalThis.HTMLElement,
  };
  const toastEvents = [];
  const routerEvents = [];
  let resolveMutation;
  let mutationCalls = 0;
  const mutation = new Promise((resolve) => { resolveMutation = resolve; });
  const { DashboardMutationObserver, getEffect } = loadObserver({
    postMutation: () => {
      mutationCalls += 1;
      return mutation;
    },
    toastEvents,
    routerEvents,
  });

  class TestFormData {
    fields = new Map();
    constructor(form) {
      this.form = form;
    }
    set(key, value) {
      this.fields.set(key, value);
    }
  }
  class TestForm {
    dataset = { dashboardAction: "plan-save", loadingMessage: "Saving plan..." };
    attributes = new Map();
    button = { disabled: false, attributes: new Map(), setAttribute(name, value) { this.attributes.set(name, value); }, removeAttribute(name) { this.attributes.delete(name); } };
    querySelectorAll() { return [this.button]; }
    setAttribute(name, value) { this.attributes.set(name, value); }
    removeAttribute(name) { this.attributes.delete(name); }
  }
  globalThis.document = {
    addEventListener(_type, listener, capture) {
      assert.equal(capture, true);
      this.listener = listener;
    },
    removeEventListener() {},
  };
  globalThis.window = { location: { origin: "https://app.example", pathname: "/dashboard/admin/plans", search: "", hash: "" } };
  globalThis.FormData = TestFormData;
  globalThis.HTMLFormElement = TestForm;
  globalThis.HTMLElement = class HTMLElement {};

  try {
    DashboardMutationObserver();
    getEffect()();

    const form = new TestForm();
    let prevented = false;
    let propagationStopped = false;
    const submission = globalThis.document.listener({
      target: form,
      submitter: undefined,
      preventDefault() { prevented = true; },
      stopImmediatePropagation() { propagationStopped = true; },
    });

    assert.equal(prevented, true);
    assert.equal(propagationStopped, true);
    assert.equal(form.dataset.mutationPending, "true");
    assert.equal(form.button.disabled, true);
    assert.equal(mutationCalls, 1);
    assert.deepEqual(routerEvents, []);

    routerEvents.push(["push", "/dashboard/events"]);
    assert.deepEqual(routerEvents, [["push", "/dashboard/events"]]);
    resolveMutation({ result: { success: "Plan saved." } });
    await submission;

    assert.equal(form.dataset.mutationPending, undefined);
    assert.equal(form.button.disabled, false);
    assert.deepEqual(toastEvents[0], ["show", "Saving plan...", "loading", { deduplicate: false }]);
    assert.deepEqual(toastEvents[1], ["update", "toast-id", "Plan saved.", "success"]);
    assert.deepEqual(routerEvents, [["push", "/dashboard/events"], ["refresh"]]);
  } finally {
    globalThis.document = originalGlobals.document;
    globalThis.window = originalGlobals.window;
    globalThis.FormData = originalGlobals.FormData;
    globalThis.HTMLFormElement = originalGlobals.HTMLFormElement;
    globalThis.HTMLElement = originalGlobals.HTMLElement;
  }
});

test("workspace switching clears offline data and reloads without reusing the client router cache", async () => {
  const originalGlobals = {
    document: globalThis.document,
    window: globalThis.window,
    FormData: globalThis.FormData,
    HTMLFormElement: globalThis.HTMLFormElement,
    HTMLElement: globalThis.HTMLElement,
  };
  const toastEvents = [];
  const routerEvents = [];
  const offlineEvents = [];
  const locationEvents = [];
  const { DashboardMutationObserver, getEffect } = loadObserver({
    postMutation: async () => ({ redirectTo: "/dashboard", result: { success: "Workspace changed." } }),
    toastEvents,
    routerEvents,
    offlineEvents,
  });

  class TestFormData {
    constructor() {}
    set() {}
  }
  class TestForm {
    dataset = { dashboardAction: "workspace-switch" };
    button = { disabled: false, setAttribute() {}, removeAttribute() {} };
    querySelectorAll() { return [this.button]; }
    setAttribute() {}
    removeAttribute() {}
  }
  globalThis.document = {
    addEventListener(_type, listener) { this.listener = listener; },
    removeEventListener() {},
  };
  globalThis.window = {
    location: {
      origin: "https://app.example",
      pathname: "/dashboard/events",
      search: "",
      hash: "",
      replace: (url) => locationEvents.push(url),
    },
  };
  globalThis.FormData = TestFormData;
  globalThis.HTMLFormElement = TestForm;
  globalThis.HTMLElement = class HTMLElement {};

  try {
    DashboardMutationObserver();
    getEffect()();
    await globalThis.document.listener({
      target: new TestForm(),
      submitter: undefined,
      preventDefault() {},
      stopImmediatePropagation() {},
    });

    assert.deepEqual(offlineEvents, ["check-in", "guest"]);
    assert.deepEqual(locationEvents, ["https://app.example/dashboard"]);
    assert.deepEqual(routerEvents, []);
  } finally {
    globalThis.document = originalGlobals.document;
    globalThis.window = originalGlobals.window;
    globalThis.FormData = originalGlobals.FormData;
    globalThis.HTMLFormElement = originalGlobals.HTMLFormElement;
    globalThis.HTMLElement = originalGlobals.HTMLElement;
  }
});
