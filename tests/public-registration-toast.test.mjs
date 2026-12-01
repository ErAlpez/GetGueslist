import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const source = fs.readFileSync(path.join(root, "src/components/public-registration-form.tsx"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

test("public registration keeps feedback inline and opts out of global toast observation", () => {
  let actionToastCalls = 0;
  const mocks = {
    react: { useActionState: () => [{}, () => {}, false] },
    "lucide-react": { LoaderCircle: "LoaderCircle" },
    "@/app/register/[eventId]/actions": { registerForEventAction: () => {} },
    "@/components/preferences-provider": { usePreferences: () => ({ t: (message) => message }) },
    "@/components/toast-provider": {
      useActionToastFeedback: () => { actionToastCalls += 1; },
    },
    "@/lib/attendee-categories": {
      attendeeCategories: ["GENERAL"],
      attendeeCategoryLabels: { GENERAL: "General" },
    },
  };
  const loaded = { exports: {} };
  new Function("require", "module", "exports", output)((name) => {
    if (name === "react/jsx-runtime") return require(name);
    if (!Object.hasOwn(mocks, name)) throw new Error(`Unexpected dependency: ${name}`);
    return mocks[name];
  }, loaded, loaded.exports);

  const tree = loaded.exports.PublicRegistrationForm({ eventId: "event-1" });
  assert.equal(tree.props["data-toast-managed"], true);
  assert.equal(actionToastCalls, 0);
});
