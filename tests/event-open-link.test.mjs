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

function loadPendingHelper(getPending, setPending) {
  return loadTypeScript("src/components/event-navigation-pending.ts", {
    react: {
      ...React,
      useEffect: (effect) => { effect(); },
      useState: () => [getPending(), setPending],
    },
  });
}

function navigationMocks(pendingHelper) {
  const icon = (props) => React.createElement("svg", props);
  let prefetch = false;
  return {
    react: {
      ...React,
      useState: () => [prefetch, (value) => { prefetch = value; }],
    },
    "next/link": {
      __esModule: true,
      default: ({ children, ...props }) => React.createElement("a", { ...props, prefetch: undefined }, children),
    },
    "lucide-react": { ArrowRight: icon, LoaderCircle: icon },
    "@/components/event-navigation-pending": pendingHelper,
  };
}

function clickEvent({ metaKey = false } = {}) {
  return {
    defaultPrevented: false,
    button: 0,
    metaKey,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
  };
}

test("clicking the event title shows the row arrow's pending icon", () => {
  let pending = false;
  const setPending = (value) => { pending = value; };
  const pendingHelper = loadPendingHelper(() => pending, setPending);
  const eventOpenLink = loadTypeScript(
    "src/components/event-open-link.tsx",
    navigationMocks(pendingHelper),
  ).default;
  const eventNameLink = loadTypeScript(
    "src/components/event-name-link.tsx",
    navigationMocks(pendingHelper),
  ).default;
  const arrowProps = {
    eventName: "Workshop 2027",
    href: "/dashboard/events/workshop-2027",
  };

  renderToStaticMarkup(React.createElement(eventOpenLink, arrowProps));
  eventNameLink({ children: "Workshop 2027", href: arrowProps.href }).props.onClick(clickEvent());
  const html = renderToStaticMarkup(React.createElement(eventOpenLink, arrowProps));

  assert.equal(pending, true);
  assert.match(html, /aria-label="Opening Workshop 2027"/);
  assert.match(html, /class="spin"/);
});

test("opening the title in another tab does not set the row pending", () => {
  let pending = false;
  const setPending = (value) => { pending = value; };
  const pendingHelper = loadPendingHelper(() => pending, setPending);
  const eventOpenLink = loadTypeScript(
    "src/components/event-open-link.tsx",
    navigationMocks(pendingHelper),
  ).default;
  const eventNameLink = loadTypeScript(
    "src/components/event-name-link.tsx",
    navigationMocks(pendingHelper),
  ).default;
  const href = "/dashboard/events/workshop-2027";

  renderToStaticMarkup(React.createElement(eventOpenLink, { eventName: "Workshop 2027", href }));
  eventNameLink({ children: "Workshop 2027", href }).props.onClick(clickEvent({ metaKey: true }));

  assert.equal(pending, false);
});

test("event links prefetch their destination on pointer intent", () => {
  const pendingHelper = loadPendingHelper(() => false, () => {});
  const nameLinkMocks = navigationMocks(pendingHelper);
  const openLinkMocks = navigationMocks(pendingHelper);
  const eventNameLink = loadTypeScript("src/components/event-name-link.tsx", nameLinkMocks).default;
  const eventOpenLink = loadTypeScript("src/components/event-open-link.tsx", openLinkMocks).default;
  const href = "/dashboard/events/workshop-2027";

  const nameLink = eventNameLink({ children: "Workshop 2027", href });
  const openLink = eventOpenLink({ eventName: "Workshop 2027", href });
  assert.equal(nameLink.props.prefetch, false);
  assert.equal(openLink.props.prefetch, false);

  nameLink.props.onPointerEnter();
  openLink.props.onPointerEnter();
  assert.equal(eventNameLink({ children: "Workshop 2027", href }).props.prefetch, true);
  assert.equal(eventOpenLink({ eventName: "Workshop 2027", href }).props.prefetch, true);
});
