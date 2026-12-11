import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { PassThrough } from "node:stream";
import test from "node:test";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToPipeableStream, renderToStaticMarkup } from "react-dom/server";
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
  const page = loadTypeScript("src/app/dashboard/events/(list)/page.tsx", {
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

test("dashboard routes show recognizable destination loading screens", () => {
  const heading = loadTypeScript("src/components/dashboard-loading-heading.tsx", {
    "@/components/preferences-provider": { usePreferences: () => ({ t: (text) => text }) },
  });
  const headingMock = { "@/components/dashboard-loading-heading": heading };
  const skeleton = loadTypeScript("src/components/dashboard-route-skeleton.tsx", headingMock);
  const overview = loadTypeScript("src/components/dashboard-loading-content.tsx", headingMock);
  let pathname = "/dashboard";
  const loadingContent = loadTypeScript("src/components/dashboard-route-loading-content.tsx", {
    "next/navigation": { usePathname: () => pathname },
    "@/components/dashboard-route-skeleton": skeleton,
    "@/components/dashboard-loading-content": overview,
  });
  const routes = [
    ["events/(list)", "My events"],
    ["events/[eventId]/(detail)", "Event details"],
    ["attendees", "Attendees"],
    ["tickets", "Tickets"],
    ["check-in", "Check-in"],
    ["reports", "Reports &amp; analytics"],
    ["billing", "Subscription &amp; billing"],
    ["settings", "Settings"],
    ["files", "Workspace files"],
    ["events/new", "Create an event"],
    ["events/[eventId]/edit", "Edit event"],
    ["events/[eventId]/guestlist/add", "Add a guest"],
    ["admin/plans", "Plan management"],
  ];

  for (const [route, title] of routes) {
    const loading = loadTypeScript(`src/app/dashboard/${route}/loading.tsx`, {
      "@/components/dashboard-route-skeleton": skeleton,
    });
    const html = renderToStaticMarkup(React.createElement(loading.default));
    assert.ok(html.includes(`<h1>${title}</h1>`), `${route} has a visible heading`);
    assert.match(html, /aria-busy="true"/);
  }
  assert.match(renderToStaticMarkup(React.createElement(loadingContent.DashboardRouteLoadingContent)), /<h1>Overview<\/h1>/);
  pathname = "/dashboard/events/example-event/edit";
  assert.match(renderToStaticMarkup(React.createElement(loadingContent.DashboardRouteLoadingContent)), /<h1>Edit event<\/h1>/);
});

test("loading screen headings use the current language", () => {
  const heading = loadTypeScript("src/components/dashboard-loading-heading.tsx", {
    "@/components/preferences-provider": { usePreferences: () => ({ t: (text) => text === "Tickets" ? "Entradas" : text }) },
  });
  const html = renderToStaticMarkup(React.createElement(heading.DashboardLoadingHeading, {
    title: "Tickets",
    kicker: "TICKETING",
    description: "Unique QR tickets issued to your guests.",
  }));
  assert.match(html, /<h1>Entradas<\/h1>/);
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

test("automated deliveries navigation has a usable loading screen without fabricated results", () => {
  const loading = loadTypeScript("src/app/dashboard/events/[eventId]/communications/loading.tsx", {
    "next/link": {
      __esModule: true,
      default: ({ children, ...props }) => React.createElement("a", props, children),
    },
    "lucide-react": new Proxy({}, { get: () => () => null }),
  });
  const html = renderToStaticMarkup(React.createElement(loading.default));

  assert.match(html, /<h1>Automated deliveries<\/h1>/);
  assert.match(html, /role="status">Preparing delivery history/);
  assert.match(html, /href="\/dashboard\/events"/);
  assert.doesNotMatch(html, /No certificate, reminder, or follow-up deliveries have been queued/);
});

test("delivery history streams after the event heading and uses the canonical back link", async () => {
  let release;
  const pendingDeliveries = new Promise((resolve) => { release = resolve; });
  let deliveryQuery;
  let receivedRows;
  const page = loadTypeScript("src/app/dashboard/events/[eventId]/communications/page.tsx", {
    "next/link": { __esModule: true, default: "a" },
    "next/navigation": { notFound: () => { throw new Error("not found"); } },
    "lucide-react": new Proxy({}, { get: () => () => null }),
    "@/components/event-delivery-list": {
      EventDeliveryList: (props) => {
        receivedRows = props.rows;
        return React.createElement("p", null, `Deliveries: ${props.rows.length}`);
      },
    },
    "@/lib/preferences": { getPreferences: async () => ({ locale: "en" }) },
    "@/lib/workspace": { requireWorkspacePermission: async () => ({ workspace: { id: "workspace-1" } }) },
    "@/lib/prisma": {
      getPrisma: () => ({
        event: { findFirst: async () => ({ id: "event-1", slug: "event-slug", name: "Example", timezone: "UTC" }) },
        automatedEmailDelivery: { findMany: async (args) => { deliveryQuery = args; return pendingDeliveries; } },
      }),
    },
  });
  const element = await page.default({ params: Promise.resolve({ eventId: "event-1" }) });
  let html = "";
  const stream = new PassThrough();
  stream.on("data", (chunk) => { html += chunk.toString(); });
  const completed = new Promise((resolve, reject) => {
    stream.on("end", resolve);
    stream.on("error", reject);
  });
  const shell = new Promise((resolve, reject) => {
    const render = renderToPipeableStream(element, {
      onShellReady() { render.pipe(stream); resolve(); },
      onShellError: reject,
      onError: reject,
    });
  });
  try {
    await shell;
    assert.match(html, /Automated deliveries/);
    assert.match(html, /Preparing delivery history/);
    assert.match(html, /href="\/dashboard\/events\/event-slug"/);
    assert.doesNotMatch(html, /Deliveries: 1/);
    assert.deepEqual(deliveryQuery.where, { registration: { eventId: "event-1" } });
  } finally {
    release([{
      id: "delivery-1",
      registration: { attendee: { firstName: "Ada", lastName: "Lovelace" } },
      kind: "PRE_EVENT_REMINDER",
      status: "PENDING",
      attempts: 0,
      scheduledAt: new Date("2026-12-01T10:00:00Z"),
      sentAt: null,
    }]);
  }
  await completed;
  assert.match(html, /Deliveries: 1/);
  assert.equal(receivedRows[0].guestName, "Ada Lovelace");
});

test("raffle back navigation uses the canonical event slug", async () => {
  const picker = loadTypeScript("src/components/live-raffle-picker.tsx", {
    "next/link": { __esModule: true, default: "a" },
    "lucide-react": new Proxy({}, { get: () => () => null }),
    "@/components/toast-provider": {},
    "@/components/dashboard-mutation-request": {},
  });
  const page = loadTypeScript("src/app/dashboard/events/[eventId]/raffle/page.tsx", {
    "next/navigation": { notFound: () => { throw new Error("not found"); } },
    "@/components/live-raffle-picker": picker,
    "@/lib/workspace": { requireWorkspacePermission: async () => ({ workspace: { id: "workspace-1" } }) },
    "@/lib/prisma": {
      getPrisma: () => ({
        event: { findFirst: async () => ({ id: "event-1", slug: "event-slug", name: "Example" }) },
        eventRegistration: { count: async () => 0, findMany: async () => [] },
        raffleDraw: { findMany: async () => [] },
      }),
    },
    "./raffle.css": {},
  });
  const html = renderToStaticMarkup(await page.default({ params: Promise.resolve({ eventId: "event-1" }) }));
  assert.match(html, /href="\/dashboard\/events\/event-slug"/);
});
