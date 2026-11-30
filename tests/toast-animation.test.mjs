import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function loadToastProvider() {
  const modules = {
    react: {
      useEffect: () => {},
      useRef: () => ({ current: null }),
      useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
    },
    "react/jsx-runtime": {
      Fragment: Symbol("Fragment"),
      jsx: (type, props, key) => ({ type, props, key }),
      jsxs: (type, props, key) => ({ type, props, key }),
    },
    "lucide-react": {
      AlertCircle: () => null,
      CheckCircle2: () => null,
      LoaderCircle: () => null,
      X: () => null,
    },
    "@/components/preferences-provider": { usePreferences: () => ({ t: (message) => message }) },
  };
  const source = fs.readFileSync(path.join(root, "src/components/toast-provider.tsx"), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", output)((name) => {
    if (!Object.hasOwn(modules, name)) throw new Error(`Unexpected dependency: ${name}`);
    return modules[name];
  }, loaded, loaded.exports);
  return loaded.exports;
}

function readToastNodes(provider) {
  const tree = provider.ToastProvider({ children: null });
  const stack = tree.props.children.find((child) => child?.props?.className === "toast-stack");
  return stack.props.children;
}

test("toast dismissals slide out and new matching toasts do not reuse leaving toasts", async () => {
  const { dismissToast, showToast, ToastProvider } = loadToastProvider();
  const firstId = showToast("Working...");
  dismissToast(firstId);

  const leavingToast = readToastNodes({ ToastProvider })[0];
  assert.match(leavingToast.props.className, /app-toast-leaving/);

  const nextId = showToast("Working...");
  assert.notEqual(nextId, firstId);
  assert.equal(readToastNodes({ ToastProvider }).length, 2);

  dismissToast(nextId);
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.deepEqual(readToastNodes({ ToastProvider }), []);
});
