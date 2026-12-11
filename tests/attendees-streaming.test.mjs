import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { PassThrough } from "node:stream";
import test from "node:test";
import { renderToPipeableStream } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);

test("attendee controls stream before registration records finish loading", async () => {
  let release;
  const records = new Promise((resolve) => { release = resolve; });
  const prisma = {
    event: { findMany: async () => [{ id: "event-1", name: "Example" }] },
    eventRegistration: {
      count: async () => { await records; return 0; },
      findMany: async () => { await records; return []; },
    },
  };
  const mockComponent = () => null;
  const mocks = {
    "next/link": { __esModule: true, default: "a" },
    "lucide-react": new Proxy({}, { get: () => mockComponent }),
    "@/lib/attendee-categories": { attendeeCategories: [] },
    "@/lib/prisma": { getPrisma: () => prisma },
    "@/lib/workspace": { requireWorkspaceSection: async () => ({ user: { id: "user-1" }, workspace: { id: "workspace-1", name: "Workspace" }, membership: { role: "OWNER" }, subscription: {} }) },
    "@/lib/workspace-roles": { workspaceRoleHasPermission: () => true },
    "@/lib/plan-features": { workspaceHasFeature: () => true },
    "@/lib/preferences": { getPreferences: async () => ({ locale: "en" }) },
    "@/lib/localization": { localizeNode: (node) => node },
    "@/lib/date-range": { parseDateParam: () => null },
    "@/components/venuguestpass-date-range": { VenuGuestPassDateRange: mockComponent },
    "@/components/guest-csv-import": { GuestCsvImport: mockComponent },
    "@/components/download-button": { DownloadButton: mockComponent },
    "@/components/animated-metric": { AnimatedMetric: mockComponent },
    "@/components/venuguestpass-offline-cache": { VenuGuestPassOfflineCache: mockComponent },
  };
  const source = fs.readFileSync(new URL("../src/app/dashboard/attendees/page.tsx", import.meta.url), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", output)(
    (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name),
    loaded,
    loaded.exports,
  );
  const page = await loaded.exports.default({ searchParams: Promise.resolve({}) });
  let html = "";
  const stream = new PassThrough();
  stream.on("data", (chunk) => { html += chunk.toString(); });
  const completed = new Promise((resolve, reject) => {
    stream.on("end", resolve);
    stream.on("error", reject);
  });
  const shell = new Promise((resolve, reject) => {
    const render = renderToPipeableStream(page, {
      onShellReady() { render.pipe(stream); resolve(); },
      onShellError: reject,
      onError: reject,
    });
  });
  await shell;
  assert.match(html, /Search name or email/);
  assert.match(html, /Loading attendees/);
  assert.doesNotMatch(html, /Your attendee list is ready/);
  release();
  await completed;
  assert.match(html, /Your attendee list is ready/);
});
