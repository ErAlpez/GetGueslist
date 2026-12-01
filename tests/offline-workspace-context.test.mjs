import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function loadContext() {
  let effect;
  const modules = {
    react: { useEffect: (callback) => { effect = callback; } },
    "@/lib/offline-venuguestpass": {
      clearOfflineVenuGuestPassData: () => {},
      offlineVenuGuestPassIdentityKey: "offline-identity",
    },
    "@/lib/offline-checkin": { clearOfflineCheckInQueue: () => {} },
  };
  const source = fs.readFileSync(path.join(root, "src/components/offline-workspace-context.tsx"), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", output)((name) => {
    if (!Object.hasOwn(modules, name)) throw new Error(`Unexpected dependency: ${name}`);
    return modules[name];
  }, loaded, loaded.exports);
  return { OfflineWorkspaceContext: loaded.exports.OfflineWorkspaceContext, getEffect: () => effect };
}

test("restoring a cached page after a workspace switch reloads under the current identity", () => {
  const originalWindow = globalThis.window;
  const identities = new Map([["offline-identity", JSON.stringify({ userId: "user-1", workspaceId: "workspace-1" })]]);
  const listeners = new Map();
  let reloads = 0;
  globalThis.window = {
    localStorage: {
      getItem: (key) => identities.get(key) ?? null,
      setItem: (key, value) => identities.set(key, value),
    },
    addEventListener: (type, listener) => listeners.set(type, listener),
    removeEventListener: (type) => listeners.delete(type),
    location: { reload: () => { reloads += 1; } },
  };

  try {
    const { OfflineWorkspaceContext, getEffect } = loadContext();
    OfflineWorkspaceContext({ userId: "user-1", workspaceId: "workspace-1" });
    const cleanup = getEffect()();

    identities.set("offline-identity", JSON.stringify({ userId: "user-1", workspaceId: "workspace-2" }));
    listeners.get("pageshow")({ persisted: true });

    assert.equal(reloads, 1);
    cleanup();
    assert.equal(listeners.has("pageshow"), false);
  } finally {
    globalThis.window = originalWindow;
  }
});
