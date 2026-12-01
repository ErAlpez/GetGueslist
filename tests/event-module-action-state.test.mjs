import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test("React action-state forms are not intercepted before React handles their result", () => {
  const files = [
    "src/app/dashboard/billing/paddle-pending-checkout-control.tsx",
    "src/app/dashboard/billing/paddle-plan-upgrade-form.tsx",
    "src/app/dashboard/billing/paddle-subscription-renewal-control.tsx",
    "src/components/attendee-form.tsx",
    "src/components/event-attachments-manager.tsx",
    "src/components/event-checkpoints-manager.tsx",
    "src/components/event-form.tsx",
    "src/components/event-logo-form.tsx",
    "src/components/event-modules-manager.tsx",
    "src/components/registration-form-builder.tsx",
    "src/components/super-admin-plan-editor.tsx",
    "src/components/super-admin-subscription-editor.tsx",
    "src/components/workspace-file-library.tsx",
  ];

  for (const file of files) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.match(source, /useActionState/, `${file} should use React action state`);
    const forms = [...source.matchAll(/<form\b[^>]*>/gs)].map(([form]) => form);
    for (const form of forms.filter((tag) => /action=\{/.test(tag))) {
      assert.doesNotMatch(form, /data-dashboard-action/, `${file} has an intercepted React action-state form`);
    }
  }
});
