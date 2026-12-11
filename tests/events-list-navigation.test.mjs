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

function loadTypeScript(file, mocks = {}) {
  const source = fs.readFileSync(path.join(root, file), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loaded = { exports: {} };
  const localRequire = (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name);
  new Function("require", "module", "exports", output)(localRequire, loaded, loaded.exports);
  return loaded.exports;
}

test("My Events links directly to the canonical event slug", async () => {
  const event = {
    id: "event-id",
    slug: "community-founders-breakfast",
    name: "Community founders breakfast",
    category: "Meetup",
    format: "PHYSICAL",
    startsAt: new Date("2026-12-01T10:00:00.000Z"),
    endsAt: new Date("2026-12-01T12:00:00.000Z"),
    timezone: "Asia/Manila",
    venue: "Main hall",
    capacity: null,
    status: "DRAFT",
    _count: { registrations: 0 },
  };
  let eventQuery;
  const page = loadTypeScript("src/app/dashboard/events/page.tsx", {
    "next/link": {
      __esModule: true,
      default: ({ children, ...props }) => React.createElement("a", props, children),
    },
    "lucide-react": {
      ArrowLeft: () => null,
      ArrowRight: () => null,
      CalendarDays: () => null,
      Plus: () => null,
      Search: () => null,
    },
    "@/lib/prisma": {
      getPrisma: () => ({
        event: {
          count: async () => 1,
          findMany: async (args) => { eventQuery = args; return [event]; },
        },
      }),
    },
    "@/lib/workspace": {
      requireWorkspaceSection: async () => ({
        workspace: { id: "workspace-1" },
        membership: { role: "OWNER" },
      }),
    },
    "@/lib/workspace-roles": { workspaceRoleHasPermission: () => true },
    "@/lib/preferences": { getPreferences: async () => ({ locale: "en" }) },
    "@/lib/localization": { localizeNode: (node) => node },
    "@/components/animated-metric": {
      AnimatedMetric: ({ value }) => React.createElement("span", null, value),
    },
    "@/components/event-name-link": {
      __esModule: true,
      default: ({ children, href, ...props }) => React.createElement("a", { ...props, href }, children),
    },
    "@/components/event-open-link": {
      __esModule: true,
      default: ({ eventName, href }) => React.createElement("a", { "aria-label": `View ${eventName}`, href }),
    },
  });
  const html = renderToStaticMarkup(await page.default({ searchParams: Promise.resolve({}) }));
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map(([, href]) => href);

  assert.equal(eventQuery.select.slug, true);
  assert.ok(hrefs.includes(`/dashboard/events/${event.slug}`));
  assert.ok(!hrefs.includes(`/dashboard/events/${event.id}`));
});

test("raffle navigation has a usable loading screen without fabricated results", () => {
  const loading = loadTypeScript("src/app/dashboard/events/[eventId]/raffle/loading.tsx", {
    "next/link": {
      __esModule: true,
      default: ({ children, ...props }) => React.createElement("a", props, children),
    },
    "lucide-react": new Proxy({}, { get: () => () => null }),
    "./raffle.css": {},
  });
  const html = renderToStaticMarkup(React.createElement(loading.default));

  assert.match(html, /<h1>Live Raffle<\/h1>/);
  assert.match(html, /role="status">Preparing your raffle/);
  assert.match(html, /href="\/dashboard\/events"/);
  assert.match(html, /<button[^>]*disabled[^>]*>\s*Spin The Draw<\/button>/);
  assert.doesNotMatch(html, /No winners yet|Ready to draw|0 Checked In/);
});
