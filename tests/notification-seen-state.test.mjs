import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const source = fs.readFileSync(path.join(root, "src/lib/notification-seen-state.ts"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const loaded = { exports: {} };
new Function("module", "exports", output)(loaded, loaded.exports);

test("notification seen state updates immediately and can roll back without overwriting confirmed changes", () => {
  const original = [
    { id: "unread", seenAt: null, eventName: "Launch" },
    { id: "already-seen", seenAt: "2030-01-01T00:00:00.000Z", eventName: "Meetup" },
  ];
  const optimisticAt = "2030-01-02T00:00:00.000Z";
  const optimistic = loaded.exports.markNotificationsOptimistically(
    original,
    new Set(["unread"]),
    optimisticAt,
  );
  assert.equal(optimistic[0].seenAt, optimisticAt);
  assert.equal(optimistic[1], original[1]);

  const serverConfirmed = optimistic.map((item) =>
    item.id === "unread" ? { ...item, seenAt: "2030-01-02T00:00:01.000Z" } : item,
  );
  const rolledBack = loaded.exports.rollbackOptimisticNotificationSeen(
    serverConfirmed,
    new Set(["unread"]),
    optimisticAt,
  );
  assert.equal(rolledBack[0].seenAt, "2030-01-02T00:00:01.000Z");
  assert.equal(rolledBack[1], original[1]);
});
