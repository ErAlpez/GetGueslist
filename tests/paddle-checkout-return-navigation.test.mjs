import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import React from "react";
import ts from "typescript";
import fs from "node:fs";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const source = fs.readFileSync(path.join(root, "src/components/paddle-checkout-autostart.tsx"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

const Link = () => null;
const icon = () => React.createElement("svg");
const mocks = {
  react: {
    useEffect: () => {},
    useRef: () => ({ current: null }),
    useState: (initial) => [initial, () => {}],
  },
  "next/link": { __esModule: true, default: Link },
  "next/script": { __esModule: true, default: () => null },
  "lucide-react": Object.fromEntries(["ArrowLeft", "CheckCircle2", "CircleAlert", "LoaderCircle", "ShieldCheck"].map((name) => [name, icon])),
  "@/components/brand-mark": { BrandMark: () => null },
  "@/lib/paddle-js-client": { initializePaddle: () => { throw new Error("Checkout must not initialize in this test."); } },
  "./paddle-checkout-autostart.css": {},
};
const loaded = { exports: {} };
const localRequire = (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name);
new Function("require", "module", "exports", output)(localRequire, loaded, loaded.exports);

function findLink(element) {
  if (!element || typeof element !== "object") return null;
  if (Array.isArray(element)) {
    for (const child of element) {
      const link = findLink(child);
      if (link) return link;
    }
    return null;
  }
  if (element.type === Link) return element;
  return findLink(element.props?.children);
}

test("returning to billing forces a fresh document navigation", () => {
  const tree = loaded.exports.PaddleCheckoutAutostart({
    clientToken: "",
    customerId: null,
    environment: "live",
    transactionId: "",
    usePaymentLink: false,
  });
  const link = findLink(tree);
  assert.ok(link);
  assert.equal(link.props.href, "/dashboard/billing");
  assert.equal(link.props.prefetch, false);

  const originalWindow = globalThis.window;
  let destination = null;
  let prevented = false;
  globalThis.window = { location: { assign: (href) => { destination = href; } } };
  try {
    link.props.onClick({
      defaultPrevented: false,
      button: 0,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      currentTarget: { href: "https://app.example/dashboard/billing" },
      preventDefault: () => { prevented = true; },
    });
  } finally {
    globalThis.window = originalWindow;
  }

  assert.equal(prevented, true);
  assert.equal(destination, "https://app.example/dashboard/billing");
});
