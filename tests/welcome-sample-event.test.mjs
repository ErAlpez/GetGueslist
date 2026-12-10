import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const source = fs.readFileSync(path.join(root, "src/lib/welcome-sample-event.ts"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

function loadWelcomeSampleEvent() {
  const loaded = { exports: {} };
  new Function("require", "module", "exports", output)(
    (name) => {
      if (name === "server-only") return {};
      if (name === "@/lib/tickets") {
        return {
          createTicketToken: (id) => `signed:${id}`,
          hashTicketToken: (token) => `hash:${token}`,
        };
      }
      return require(name);
    },
    loaded,
    loaded.exports,
  );
  return loaded.exports;
}

test("welcome sample event includes 25 guests with active check-in tickets", async () => {
  const saved = {};
  const transaction = {
    event: {
      create: async ({ data }) => {
        saved.event = data;
        return { id: "sample-event" };
      },
    },
    ticketType: {
      create: async ({ data }) => {
        saved.ticketType = data;
        return { id: "general-admission" };
      },
    },
    attendee: {
      createMany: async ({ data }) => { saved.attendees = data; },
    },
    eventRegistration: {
      createMany: async ({ data }) => { saved.registrations = data; },
    },
    ticket: {
      createMany: async ({ data }) => { saved.tickets = data; },
    },
    activityLog: {
      create: async ({ data }) => { saved.activityLog = data; },
    },
  };
  const { createWelcomeSampleEvent } = loadWelcomeSampleEvent();

  const event = await createWelcomeSampleEvent(transaction, "workspace-1", "user-1");

  assert.deepEqual(event, { id: "sample-event" });
  assert.equal(saved.event.name, "Sample Tech Meetup — 25 Guests");
  assert.equal(saved.event.status, "DRAFT");
  assert.equal(saved.event.visibility, "PRIVATE");
  assert.equal(saved.attendees.length, 25);
  assert.equal(saved.registrations.length, 25);
  assert.equal(saved.tickets.length, 25);
  assert.ok(saved.registrations.every((registration) => registration.rsvpStatus === "ACCEPTED"));
  assert.ok(saved.tickets.every((ticket) => ticket.status === "ACTIVE" && ticket.tokenHash.startsWith("hash:signed:")));
  assert.equal(saved.activityLog.entityId, event.id);
});
