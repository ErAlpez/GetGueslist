import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const source = fs.readFileSync(path.join(root, "src/components/landing-plan-checkout-button.tsx"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const mocks = {
  "react/jsx-runtime": require("react/jsx-runtime"),
  "lucide-react": { ArrowRight: () => null },
  "@/components/landing-auth-modal": { LandingAuthTrigger: () => null },
  "@/components/plan-pricing-period": { useBillingPeriod: () => "annual" },
};
const localRequire = (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name);
const loaded = { exports: {} };
new Function("require", "module", "exports", output)(localRequire, loaded, loaded.exports);

test("public paid-plan selection carries the annual plan choice into billing", () => {
  const tree = loaded.exports.LandingPlanCheckoutButton({
    planCode: "PROFESSIONAL",
    planName: "Max",
  });

  assert.equal(tree.props.callbackURL, "/dashboard/billing?plan=PROFESSIONAL&billingPeriod=annual");
  assert.equal(tree.props.mode, "sign-up");
  assert.equal(tree.props.children.slice(0, 2).join(""), "Subscribe to Max");
});
