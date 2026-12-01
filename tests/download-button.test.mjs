import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const source = fs.readFileSync(path.join(root, "src/components/download-button.tsx"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

function loadButton(downloadResponses, job) {
  const downloadCalls = [];
  const toastEvents = [];
  const mocks = {
    react: {
      useEffect: () => {},
      useRef: (current) => ({ current }),
      useState: (initial) => [initial, () => {}],
    },
    "lucide-react": { Download: "Download", LoaderCircle: "LoaderCircle", Square: "Square" },
    "@/components/preferences-provider": { usePreferences: () => ({ t: (message) => message }) },
    "@/lib/api": {
      downloadResource: async (url, init) => {
        downloadCalls.push({ url, init });
        return downloadResponses.shift();
      },
    },
    "@/components/background-job-toast": {
      beginBackgroundJobToast: () => "toast-1",
      watchBackgroundJob: async () => job,
    },
    "@/components/toast-provider": {
      dismissToast: (...args) => toastEvents.push(["dismiss", ...args]),
      updateToast: (...args) => toastEvents.push(["update", ...args]),
    },
  };
  const loaded = { exports: {} };
  new Function("require", "module", "exports", output)((name) => {
    if (name === "react/jsx-runtime") return require(name);
    if (!Object.hasOwn(mocks, name)) throw new Error(`Unexpected dependency: ${name}`);
    return mocks[name];
  }, loaded, loaded.exports);
  return { DownloadButton: loaded.exports.DownloadButton, downloadCalls, toastEvents };
}

function findButton(node) {
  if (!node || typeof node !== "object") return null;
  if (node.type === "button") return node;
  const children = node.props?.children;
  if (Array.isArray(children)) {
    for (const child of children) {
      const button = findButton(child);
      if (button) return button;
    }
  }
  return findButton(children);
}

async function clickAndWait(button) {
  button.props.onClick({ currentTarget: button });
  await new Promise((resolve) => setImmediate(resolve));
}

test("failed background CSV export falls back to the authorized direct export route", async () => {
  const originalGlobals = {
    window: globalThis.window,
    document: globalThis.document,
    setTimeout: globalThis.setTimeout,
    createObjectURL: URL.createObjectURL,
    revokeObjectURL: URL.revokeObjectURL,
  };
  let downloaded = false;
  const link = { click: () => { downloaded = true; }, remove: () => {} };
  const { DownloadButton, downloadCalls, toastEvents } = loadButton(
    [
      new Response(JSON.stringify({ jobId: "job-1" }), { headers: { "Content-Type": "application/json" } }),
      new Response("First name,Last name\r\nAda,Lovelace", { headers: { "Content-Type": "text/csv; charset=utf-8" } }),
    ],
    { status: "FAILED", error: "The CSV export could not be prepared. Please try again." },
  );
  globalThis.window = { location: { origin: "https://app.example" }, setTimeout: () => 1 };
  globalThis.document = { createElement: () => link, body: { append: () => {} } };
  globalThis.setTimeout = () => 1;
  URL.createObjectURL = () => "blob:export";
  URL.revokeObjectURL = () => {};

  try {
    const tree = DownloadButton({
      href: "/api/guestlist/export?event=event-1",
      label: "Export CSV",
      backgroundJob: true,
    });
    await clickAndWait(findButton(tree));

    assert.equal(downloadCalls.length, 2);
    assert.equal(downloadCalls[0].init.method, "POST");
    assert.equal(downloadCalls[1].url.pathname, "/api/guestlist/export");
    assert.equal(downloadCalls[1].url.searchParams.get("event"), "event-1");
    assert.equal(downloadCalls[1].init.method, undefined);
    assert.equal(downloaded, true);
    assert.ok(toastEvents.some((event) => event[0] === "update" && event[2] === "Downloading..." && event[3] === "loading"));
    assert.ok(toastEvents.some((event) =>
      event[0] === "update" && event[2] === "CSV export downloaded directly after background export failed." && event[3] === "success",
    ));
  } finally {
    globalThis.window = originalGlobals.window;
    globalThis.document = originalGlobals.document;
    globalThis.setTimeout = originalGlobals.setTimeout;
    URL.createObjectURL = originalGlobals.createObjectURL;
    URL.revokeObjectURL = originalGlobals.revokeObjectURL;
  }
});

test("attendee CSV export downloads directly without queuing a background job", async () => {
  const originalGlobals = {
    window: globalThis.window,
    document: globalThis.document,
    setTimeout: globalThis.setTimeout,
    createObjectURL: URL.createObjectURL,
    revokeObjectURL: URL.revokeObjectURL,
  };
  let downloaded = false;
  const link = { click: () => { downloaded = true; }, remove: () => {} };
  const { DownloadButton, downloadCalls } = loadButton(
    [new Response("First name,Last name\r\nAda,Lovelace", { headers: { "Content-Type": "text/csv; charset=utf-8" } })],
    null,
  );
  globalThis.window = { location: { origin: "https://app.example" }, setTimeout: () => 1 };
  globalThis.document = { createElement: () => link, body: { append: () => {} } };
  globalThis.setTimeout = () => 1;
  URL.createObjectURL = () => "blob:export";
  URL.revokeObjectURL = () => {};

  try {
    const tree = DownloadButton({
      href: "/api/guestlist/export?event=event-1",
      label: "Export CSV",
    });
    await clickAndWait(findButton(tree));

    assert.equal(downloadCalls.length, 1);
    assert.equal(downloadCalls[0].url.pathname, "/api/guestlist/export");
    assert.equal(downloadCalls[0].url.searchParams.get("event"), "event-1");
    assert.equal(downloadCalls[0].init.method, undefined);
    assert.equal(downloaded, true);
  } finally {
    globalThis.window = originalGlobals.window;
    globalThis.document = originalGlobals.document;
    globalThis.setTimeout = originalGlobals.setTimeout;
    URL.createObjectURL = originalGlobals.createObjectURL;
    URL.revokeObjectURL = originalGlobals.revokeObjectURL;
  }
});

test("failed background and direct exports report an error without downloading", async () => {
  const originalGlobals = {
    window: globalThis.window,
    document: globalThis.document,
    setTimeout: globalThis.setTimeout,
  };
  let downloaded = false;
  const link = { click: () => { downloaded = true; }, remove: () => {} };
  const { DownloadButton, toastEvents } = loadButton(
    [
      new Response(JSON.stringify({ jobId: "job-1" }), { headers: { "Content-Type": "application/json" } }),
      Response.json({ error: "You don’t have permission to export attendees." }, { status: 403 }),
    ],
    { status: "FAILED", error: "The background export failed." },
  );
  globalThis.window = { location: { origin: "https://app.example" }, setTimeout: () => 1 };
  globalThis.document = { createElement: () => link, body: { append: () => {} } };
  globalThis.setTimeout = () => 1;

  try {
    const tree = DownloadButton({ href: "/api/guestlist/export", label: "Export CSV", backgroundJob: true });
    await clickAndWait(findButton(tree));

    assert.equal(downloaded, false);
    assert.ok(toastEvents.some((event) => event[0] === "update" && event[3] === "error"));
  } finally {
    globalThis.window = originalGlobals.window;
    globalThis.document = originalGlobals.document;
    globalThis.setTimeout = originalGlobals.setTimeout;
  }
});
