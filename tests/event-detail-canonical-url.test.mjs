import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function loadTypeScript(file, mocks) {
  const source = fs.readFileSync(path.join(root, file), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loaded = { exports: {} };
  const localRequire = (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name);
  new Function("require", "module", "exports", output)(localRequire, loaded, loaded.exports);
  return loaded.exports;
}

test("legacy event IDs redirect using only a lightweight lookup", async () => {
  const queries = [];
  const destination = "/dashboard/events/canonical-event?updated=1";
  const page = loadTypeScript("src/app/dashboard/events/[eventId]/(detail)/page.tsx", {
    "next/link": { __esModule: true, default: ({ children }) => children },
    "next/navigation": {
      notFound: () => { throw new Error("not found"); },
      redirect: (url) => { throw Object.assign(new Error("redirect"), { url }); },
    },
    "lucide-react": new Proxy({}, { get: () => () => null }),
    "@/components/registration-form-builder": { RegistrationFormBuilder: () => null },
    "@/components/event-modules-manager": { EventModulesManager: () => null },
    "@/components/event-checkpoints-manager": { EventCheckpointsManager: () => null },
    "@/components/event-attachments-manager": { EventAttachmentsManager: () => null },
    "@/components/event-more-menu": { EventMoreMenu: () => null },
    "@/app/dashboard/events/actions": { publishEventAction: () => {}, unpublishEventAction: () => {} },
    "@/lib/prisma": {
      getPrisma: () => ({
        event: {
          findFirst: async (args) => {
            queries.push(args);
            return queries.length === 1 ? null : { slug: "canonical-event" };
          },
        },
      }),
    },
    "@/lib/preferences": { getPreferences: async () => ({ locale: "en" }) },
    "@/lib/localization": { localizeNode: (node) => node },
    "@/lib/datetime": { formatEventDateRange: () => "" },
    "@/lib/event-logo": { readEventLogo: () => null },
    "@/lib/workspace": {
      requireWorkspaceSection: async () => ({
        workspace: { id: "workspace-1" },
        membership: { role: "OWNER" },
        subscription: null,
      }),
    },
    "@/lib/workspace-roles": { workspaceRoleHasPermission: () => true },
    "@/lib/plan-features": { workspaceHasFeature: () => true },
    "@/lib/registration-form": {
      isRegistrationQuestionType: () => true,
      readRegistrationQuestionOptions: () => [],
    },
    "@/components/animated-metric": { AnimatedMetric: () => null },
  });

  await assert.rejects(
    page.default({
      params: Promise.resolve({ eventId: "legacy-id" }),
      searchParams: Promise.resolve({ updated: "1" }),
    }),
    (error) => error.url === destination,
  );
  assert.equal(queries.length, 2);
  assert.deepEqual(queries[1].select, { slug: true });
  assert.equal(queries[1].where.id, "legacy-id");
});
