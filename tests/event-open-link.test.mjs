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

test("event link shows an animated status icon while navigation is pending", () => {
  const icon = (props) => React.createElement("svg", props);
  const component = loadTypeScript("src/components/event-open-link.tsx", {
    "next/link": {
      __esModule: true,
      default: ({ children, ...props }) => React.createElement("a", { ...props, prefetch: undefined }, children),
      useLinkStatus: () => ({ pending: true }),
    },
    "lucide-react": { ArrowRight: icon, LoaderCircle: icon },
  });
  const html = renderToStaticMarkup(
    React.createElement(component.EventOpenLink, {
      eventName: "Workshop 2027",
      href: "/dashboard/events/workshop-2027",
    }),
  );

  assert.match(html, /aria-label="Opening Workshop 2027"/);
  assert.match(html, /class="spin"/);
});
