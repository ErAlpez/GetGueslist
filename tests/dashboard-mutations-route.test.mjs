import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function loadRoute({ redirect = false, fail = false, failConfiguration = false } = {}) {
  const calls = [];
  class BackgroundJobConfigurationError extends Error {}
  const action = (name, value = { success: `${name} complete.` }) => async (...args) => {
    calls.push([name, ...args]);
    return value;
  };
  const modules = {
    "@/app/dashboard/attendees/actions": {
      previewGuestCsvImportAction: action("attendee-preview"),
      importGuestsFromCsvAction: action("attendee-import"),
      registerAttendeeAction: action("attendee-register"),
    },
    "@/app/dashboard/billing/actions": {
      startPlanCheckoutAction: action("billing-checkout"),
      cancelPendingPaddleCheckoutAction: action("billing-cancel-checkout"),
      disablePaddleSubscriptionRenewalAction: action("billing-cancel-renewal"),
      upgradeStarterToMaxAction: action("billing-upgrade"),
    },
    "@/app/dashboard/demo-plan/actions": { switchDemoPlanAction: action("demo-plan") },
    "@/app/dashboard/demo-role/actions": { switchDemoRoleAction: action("demo-role") },
    "@/app/dashboard/events/actions": {
      createEventAction: action("event-create"),
      updateEventAction: action("event-update"),
      publishEventAction: redirect
        ? async () => { throw Object.assign(new Error("redirect"), { digest: "NEXT_REDIRECT;push;/dashboard/events;307;" }); }
        : action("event-publish"),
      unpublishEventAction: action("event-unpublish"),
      saveEventLogoAction: action("event-logo"),
      uploadEventAttachmentAction: action("event-attachment-upload"),
      deleteEventAttachmentAction: action("event-attachment-delete"),
      saveRegistrationFormAction: action("event-registration-form"),
      updateEventModuleAction: action("event-module"),
      createEventCheckpointAction: action("event-checkpoint-create"),
      updateEventCheckpointAction: action("event-checkpoint-update"),
      deleteEventCheckpointAction: action("event-checkpoint-delete"),
      sendEventInvitationsAction: failConfiguration
        ? async () => { throw new BackgroundJobConfigurationError("Set CRON_SECRET to enable background jobs."); }
        : action("event-invitations"),
      archiveEventAction: action("event-archive"),
      deleteEventAction: action("event-delete"),
      duplicateEventAction: action("event-duplicate"),
    },
    "@/app/dashboard/events/[eventId]/raffle/actions": {
      drawRaffleWinnerAction: action("raffle-draw"),
      resetRaffleAction: action("raffle-reset"),
    },
    "@/app/dashboard/feedback/actions": { submitFeedbackAction: action("feedback-submit") },
    "@/app/dashboard/files/actions": {
      uploadWorkspaceFileAction: action("workspace-file-upload"),
      deleteWorkspaceFileAction: action("workspace-file-delete"),
    },
    "@/app/dashboard/admin/plans/actions": {
      savePlanAction: fail ? async () => { throw new Error("unexpected failure"); } : action("plan-save"),
      updateWorkspacePlanAction: action("plan-workspace-update"),
    },
    "@/app/dashboard/admin/plans/health-actions": { refreshSystemHealthAction: action("health-refresh") },
    "@/app/dashboard/admin/plans/review-actions": { moderatePlatformReviewAction: action("plan-review-moderate") },
    "@/app/dashboard/workspaces/actions": { switchWorkspaceAction: action("workspace-switch") },
    "@/lib/background-jobs": { BackgroundJobConfigurationError },
    "next/dist/client/components/http-access-fallback/http-access-fallback": {
      getAccessFallbackHTTPStatus: () => 404,
      isHTTPAccessFallbackError: () => false,
    },
    "next/dist/client/components/redirect": {
      getURLFromRedirectError: (error) => error.digest.split(";").slice(2, -2).join(";"),
    },
    "next/dist/client/components/redirect-error": {
      isRedirectError: (error) => typeof error?.digest === "string" && error.digest.startsWith("NEXT_REDIRECT;"),
    },
  };
  const source = fs.readFileSync(path.join(root, "src/app/api/dashboard/mutations/route.ts"), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const loaded = { exports: {} };
  const localRequire = (name) => Object.hasOwn(modules, name) ? modules[name] : require(name);
  new Function("require", "module", "exports", output)(localRequire, loaded, loaded.exports);
  return { calls, POST: loaded.exports.POST };
}

function mutationRequest(operation, headers = { origin: "https://app.example", host: "app.example" }) {
  const body = new FormData();
  body.set("_dashboardAction", operation);
  body.set("planName", "Starter");
  return new Request("https://app.example/api/dashboard/mutations", { method: "POST", headers, body });
}

test("Dashboard mutation endpoint rejects cross-origin requests", async () => {
  const { calls, POST } = loadRoute();
  const response = await POST(mutationRequest("plan-save", { origin: "https://attacker.example", host: "app.example" }));

  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "This request was not accepted." });
  assert.deepEqual(calls, []);
});

test("Dashboard mutation endpoint dispatches allowlisted actions and their form data", async () => {
  const { calls, POST } = loadRoute();
  const response = await POST(mutationRequest("plan-save"));

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { result: { success: "plan-save complete." } });
  assert.equal(calls[0][0], "plan-save");
  assert.deepEqual(calls[0][1], {});
  assert.equal(calls[0][2].get("planName"), "Starter");
});

test("Dashboard mutation endpoint returns controlled redirects as JSON", async () => {
  const { POST } = loadRoute({ redirect: true });
  const response = await POST(mutationRequest("event-publish"));

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { redirectTo: "/dashboard/events", result: null });
});

test("Dashboard mutation endpoint surfaces action failures as an error response", async () => {
  const { POST } = loadRoute({ fail: true });
  const originalError = globalThis.console.error;
  let logged = false;
  globalThis.console.error = () => { logged = true; };

  try {
    const response = await POST(mutationRequest("plan-save"));
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { error: "Could not complete the action. Please try again." });
    assert.equal(logged, true);
  } finally {
    globalThis.console.error = originalError;
  }
});

test("Dashboard mutation endpoint explains missing background job configuration", async () => {
  const { POST } = loadRoute({ failConfiguration: true });
  const response = await POST(mutationRequest("event-invitations"));

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Set CRON_SECRET to enable background jobs." });
});

test("Dashboard mutation endpoint rejects unknown actions", async () => {
  const { calls, POST } = loadRoute();
  const response = await POST(mutationRequest("arbitrary"));

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "Choose a valid Dashboard action." });
  assert.deepEqual(calls, []);
});
