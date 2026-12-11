import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { z } from "zod";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function load(file, mocks = {}) {
  const source = fs.readFileSync(path.join(root, file), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loaded = { exports: {} };
  const localRequire = (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name);
  new Function("require", "module", "exports", output)(localRequire, loaded, loaded.exports);
  return loaded.exports;
}

const categories = load("src/lib/attendee-categories.ts");
const details = load("src/lib/registration-details.ts");
const localization = load("src/lib/localization.ts");
process.env.NEXT_PUBLIC_APP_URL = "https://guestlist.example.test";

class TestPrismaClientKnownRequestError extends Error {
  constructor(message, { code, meta } = {}) {
    super(message);
    this.code = code;
    this.meta = meta;
  }
}

test("public form offers the manual categories and defaults to General", () => {
  const form = load("src/components/public-registration-form.tsx", {
    react: { ...React, useActionState: () => [{}, () => {}, false] },
    "@/app/register/[eventId]/actions": {},
    "@/components/preferences-provider": { usePreferences: () => ({ t: (text) => localization.translate("es", text) }) },
    "@/lib/attendee-categories": categories,
  });
  const html = renderToStaticMarkup(React.createElement(form.PublicRegistrationForm, { eventId: "event-1", questions: [] }));
  assert.match(html, /<select name="category" required="">/);
  assert.match(html, /<option value="GENERAL" selected="">General<\/option>/);
  assert.match(html, /<option value="SPEAKER">Ponente<\/option>/);
  for (const category of categories.attendeeCategories) assert.ok(html.includes(`value="${category}"`));
});

test("existing custom questions remain on the public registration form", () => {
  const form = load("src/components/public-registration-form.tsx", {
    react: { ...React, useActionState: () => [{}, () => {}, false] },
    "@/app/register/[eventId]/actions": {},
    "@/components/preferences-provider": { usePreferences: () => ({ t: (text) => text }) },
    "@/lib/attendee-categories": categories,
  });
  const html = renderToStaticMarkup(React.createElement(form.PublicRegistrationForm, {
    eventId: "event-1",
    questions: [{ id: "question-1", label: "Existing question", type: "SHORT_TEXT", required: true, options: [] }],
  }));
  assert.match(html, /Existing question/);
  assert.match(html, /<input(?=[^>]*name="question_question-1")(?=[^>]*required="")[^>]*>/);
});

test("registration shows pending progress without claiming success", () => {
  const form = load("src/components/public-registration-form.tsx", {
    react: { ...React, useActionState: () => [{ error: "Previous attempt failed." }, () => {}, true] },
    "@/app/register/[eventId]/actions": {},
    "@/components/preferences-provider": { usePreferences: () => ({ t: (text) => text }) },
    "@/lib/attendee-categories": categories,
  });
  const html = renderToStaticMarkup(React.createElement(form.PublicRegistrationForm, { eventId: "event-1" }));
  assert.match(html, /disabled="" type="submit"/);
  assert.match(html, /role="status">Submitting your registration and preparing your ticket/);
  assert.doesNotMatch(html, /Previous attempt failed/);
  assert.doesNotMatch(html, /registration (?:is )?(?:complete|confirmed)/i);
});

function registrationHarness({
  manual = false,
  existingAttendee = false,
  emailFails = false,
  transactionError = null,
  planCode = "STARTER",
} = {}) {
  const created = {};
  const sentEmails = [];
  let committed = false;
  let transactionOptions;
  const transaction = {
    event: { findFirst: async () => ({ id: "event-1", name: "Test event", timezone: "UTC", startsAt: new Date("2098-12-30"), workspaceId: "workspace-1", capacity: null, endsAt: new Date("2099-01-01"), registrationDeadline: null, status: "PUBLISHED", visibility: "PUBLIC", settings: null, registrationForm: null }) },
    subscription: { findUnique: async () => ({ plan: { code: planCode, attendeePerEventLimit: null } }) },
    eventRegistration: {
      count: async () => 0,
      findUnique: async () => null,
      create: async ({ data }) => { created.registration = data; return { id: "registration-1", ticket: { displayId: "12345678" } }; },
    },
    attendee: {
      findUnique: async () => existingAttendee ? { id: "attendee-1" } : null,
      create: async ({ data }) => { created.attendee = data; return { id: "attendee-1" }; },
      update: async ({ data }) => { created.attendeeUpdate = data; return { id: "attendee-1" }; },
    },
    ticketType: { findFirst: async () => ({ id: "type-1", capacity: null }) },
    activityLog: { create: async ({ data }) => { created.activity = data; } },
    ticket: { create: async ({ data }) => { created.ticket = data; return { id: data.id, displayId: "12345678" }; } },
  };
  const action = load(manual ? "src/app/dashboard/attendees/actions.ts" : "src/app/register/[eventId]/actions.ts", {
    "@prisma/client": {
      Prisma: {
        TransactionIsolationLevel: { Serializable: "Serializable" },
        PrismaClientKnownRequestError: TestPrismaClientKnownRequestError,
      },
    },
    "next/navigation": { redirect: (url) => { throw new Error(`redirect:${url}`); } },
    "@/lib/prisma": { getPrisma: () => ({ $transaction: async (callback, options) => {
      transactionOptions = options;
      if (transactionError) throw transactionError;
      const result = await callback(transaction);
      committed = true;
      return result;
    } }) },
    "@/lib/registration-form": {},
    "@/lib/tickets": { createTicketToken: () => "ticket-token", hashTicketToken: () => "hash" },
    "@/lib/attendee-categories": categories,
    "@/lib/registration-details": details,
    "@/lib/preferences": { getPreferences: async () => ({ locale: "en" }) },
    "@/lib/email": { sendTicketEmail: async (email) => {
      assert.equal(committed, true);
      sentEmails.push(email);
      if (emailFails) throw new Error("Delivery failed");
    } },
    "@/lib/guest-registration": {
      attendeeInput: z.object({
        eventId: z.string(),
        firstName: z.string(),
        lastName: z.string(),
        email: z.string(),
        phone: z.string(),
        age: details.registrationAge,
        gender: details.registrationGender,
        category: z.enum(categories.attendeeCategories),
      }),
      createGuestRegistration: async (input) => {
        const registration = await transaction.eventRegistration.create({
          data: {
            eventId: input.eventId,
            attendeeId: "attendee-1",
            category: input.category,
            age: input.age,
            gender: input.gender,
            rsvpStatus: "ACCEPTED",
            registrationSource: "manual",
          },
        });
        created.registration = {
          age: input.age,
          gender: input.gender,
          category: input.category,
          registrationSource: "manual",
          ...registration,
        };
        return { ticketId: "ticket-token" };
      },
      rolesAllowedToRegister: new Set(["OWNER", "ADMIN", "MANAGER"]),
    },
    "@/lib/workspace": { getWorkspaceContext: async () => ({ workspace: { id: "workspace-1" }, user: { id: "user-1" }, membership: { role: "MANAGER" } }) },
  })[manual ? "registerAttendeeAction" : "registerForEventAction"];
  return { action, created, sentEmails, get transactionOptions() { return transactionOptions; } };
}

function input(category) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ eventId: "event-1", firstName: "Alex", lastName: "Guest", email: "alex@example.test" })) form.set(key, value);
  form.set("phone", "");
  if (category !== undefined) form.set("category", category);
  return form;
}

test("selected category is saved with the registration and activity", async () => {
  const { action, created } = registrationHarness();
  await assert.rejects(action({}, input("SPEAKER")), /redirect:\/t\/ticket-token\?registered=1$/);
  assert.equal(created.registration.category, "SPEAKER");
  assert.equal(created.activity.metadata.category, "SPEAKER");
  assert.equal(created.registration.registrationSource, "online");
});

test("public registration emails the committed ticket to the submitted address", async () => {
  const h = registrationHarness();
  await assert.rejects(h.action({}, input("GENERAL")), /redirect:\/t\/ticket-token\?registered=1$/);
  assert.equal(h.sentEmails.length, 1);
  assert.equal(h.sentEmails[0].to, "alex@example.test");
  assert.equal(h.sentEmails[0].ticketUrl, "https://guestlist.example.test/t/ticket-token");
  assert.equal(h.sentEmails[0].ticketId, "12345678");
  assert.equal(h.sentEmails[0].showPlatformBranding, false);
});

test("public registration adds free-tier branding and a confirmation marker", async () => {
  const h = registrationHarness({ planCode: "FREE" });
  await assert.rejects(h.action({}, input("GENERAL")), /redirect:\/t\/ticket-token\?registered=1$/);
  assert.equal(h.sentEmails[0].showPlatformBranding, true);
});

test("public registration uses a longer transaction budget and reports an expired transaction inline", async () => {
  const transactionError = new TestPrismaClientKnownRequestError("Transaction expired.", {
    code: "P2028",
    meta: { error: "Transaction not found." },
  });
  const h = registrationHarness({ transactionError });
  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    const result = await h.action({}, input("GENERAL"));
    assert.deepEqual(result, {
      error: "Registration took too long to complete. Please try again. If this keeps happening, contact the event organizer.",
    });
  } finally {
    console.error = originalConsoleError;
  }
  assert.deepEqual(h.transactionOptions, {
    isolationLevel: "Serializable",
    maxWait: 10_000,
    timeout: 15_000,
  });
  assert.equal(h.created.registration, undefined);
  assert.equal(h.sentEmails.length, 0);
});

test("failed email delivery retains the registration and redirects to a warning", async () => {
  const h = registrationHarness({ emailFails: true });
  await assert.rejects(h.action({}, input("GENERAL")), /redirect:\/t\/ticket-token\?registered=1&email=failed$/);
  assert.ok(h.created.registration);
  assert.equal(h.sentEmails.length, 1);
});

test("does not email a ticket with an inaccessible local application URL", async () => {
  const originalUrl = process.env.NEXT_PUBLIC_APP_URL;
  try {
    process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
    const h = registrationHarness();
    await assert.rejects(h.action({}, input("GENERAL")), /redirect:\/t\/ticket-token\?registered=1&email=failed$/);
    assert.ok(h.created.registration);
    assert.equal(h.sentEmails.length, 0);
  } finally {
    process.env.NEXT_PUBLIC_APP_URL = originalUrl;
  }
});

test("older forms default to General and invalid categories are rejected", async () => {
  const h = registrationHarness();
  await assert.rejects(h.action({}, input()), /redirect:\/t\/ticket-token/);
  assert.equal(h.created.registration.category, "GENERAL");
  const invalid = registrationHarness();
  assert.deepEqual(await invalid.action({}, input("NOT_A_CATEGORY")), { error: "Choose a valid category." });
  assert.equal(invalid.created.registration, undefined);
});

test("manual and public forms show optional age and gender fields", () => {
  const react = { ...React, useActionState: () => [{}, () => {}, false] };
  const publicForm = load("src/components/public-registration-form.tsx", {
    react,
    "@/app/register/[eventId]/actions": {},
    "@/components/preferences-provider": { usePreferences: () => ({ t: (text) => text }) },
    "@/lib/attendee-categories": categories,
  });
  const manualForm = load("src/components/attendee-form.tsx", {
    react,
    "next/link": { __esModule: true, default: ({ children, ...props }) => React.createElement("a", props, children) },
    "@/app/dashboard/attendees/actions": {},
    "@/components/preferences-provider": { usePreferences: () => ({ locale: "en" }) },
    "@/lib/localization": localization,
    "@/lib/attendee-categories": categories,
  });
  for (const html of [
    renderToStaticMarkup(React.createElement(publicForm.PublicRegistrationForm, { eventId: "event-1", questions: [] })),
    renderToStaticMarkup(React.createElement(manualForm.AttendeeForm, { eventId: "event-1", eventName: "Event" })),
  ]) {
    assert.match(html, /<input(?=[^>]*name="age")(?=[^>]*type="number")[^>]*>/);
    assert.match(html, /name="gender"/);
    assert.match(html, /value="MALE"/);
    assert.match(html, /value="FEMALE"/);
    assert.doesNotMatch(html, /name="(?:company|position)"/);
  }
});

test("both registration paths save age and gender per event without changing an existing attendee", async () => {
  for (const manual of [false, true]) {
    const h = registrationHarness({ manual, existingAttendee: true });
    const form = input("GENERAL");
    form.set("age", "29");
    form.set("gender", "FEMALE");
    await assert.rejects(h.action({}, form), /redirect:/);
    assert.equal(h.created.registration.age, 29);
    assert.equal(h.created.registration.gender, "FEMALE");
    assert.equal(h.created.attendee, undefined);
  }
});

test("both registration paths accept blank fields and reject invalid ages and genders", async () => {
  for (const manual of [false, true]) {
    const h = registrationHarness({ manual });
    await assert.rejects(h.action({}, input("GENERAL")), /redirect:/);
    assert.equal(h.created.registration.age, null);
    assert.equal(h.created.registration.gender, null);
    for (const [field, value, error] of [
      ["age", "-1", "Enter an age between 0 and 150."],
      ["age", "151", "Enter an age between 0 and 150."],
      ["age", "1.5", "Enter an age between 0 and 150."],
      ["gender", "INVALID", "Choose a valid gender."],
    ]) {
      const invalid = registrationHarness({ manual });
      const form = input("GENERAL");
      form.set(field, value);
      assert.deepEqual(await invalid.action({}, form), { error });
      assert.equal(invalid.created.registration, undefined);
    }
  }
});

test("guestlist export includes the saved details without dropping legacy columns", async () => {
  const route = load("src/app/api/guestlist/export/route.ts", {
    "@/lib/workspace": { getWorkspaceContext: async () => ({ workspace: { id: "workspace-1" }, membership: { role: "OWNER" }, subscription: { plan: { features: ["csv_exports", "workspace_exports", "checkin_activity"] } } }) },
    "@/lib/prisma": {
      getPrisma: () => ({
        registrationForm: {
          findMany: async () => [{
            eventId: "event-1",
            event: { name: "Event" },
            questions: [
              { id: "question-diet", label: "Dietary requirement", position: 0 },
              { id: "question-tshirt", label: "T-shirt size", position: 1 },
            ],
          }],
        },
        eventRegistration: {
          findMany: async () => [{
            attendee: { firstName: "Alex", lastName: "Guest", email: "alex@example.test", phone: null, company: "Existing company", position: "Existing position" },
            event: { name: "Event" }, category: "GENERAL", ticket: null, registeredAt: new Date("2030-01-01T00:00:00Z"),
            age: 0, gender: "MALE",
            answers: [
              { questionId: "question-diet", value: "Vegetarian" },
              { questionId: "question-tshirt", value: ["Medium", "Large"] },
            ],
          }],
        },
      }),
    },
    "@/lib/date-range": { parseDateParam: () => undefined, exclusiveDateEnd: () => undefined },
  });
  const response = await route.GET(new Request("http://localhost/api/guestlist/export"));
  const csv = await response.text();
  assert.doesNotMatch(csv, /"Company"|"Position"/);
  assert.match(csv, /"Age","Gender"/);
  assert.match(csv, /"Dietary requirement","T-shirt size"/);
  assert.match(csv, /"Vegetarian","Medium; Large"/);
  assert.doesNotMatch(csv, /Existing company|Existing position/);
  assert.match(csv, /"0","MALE"/);
});

test("direct guest export returns its stream before loading the export rows", async () => {
  let resolveRows;
  let queryStarted = false;
  const route = load("src/app/api/guestlist/export/route.ts", {
    "@/lib/workspace": { getWorkspaceContext: async () => ({ workspace: { id: "workspace-1" }, membership: { role: "OWNER" }, subscription: { plan: { features: ["csv_exports", "workspace_exports", "checkin_activity"] } } }) },
    "@/lib/prisma": {
      getPrisma: () => ({
        event: { findFirst: async () => ({ id: "event-1" }) },
        eventRegistration: {
          findMany: () => {
            queryStarted = true;
            return new Promise((resolve) => { resolveRows = resolve; });
          },
        },
      }),
    },
    "@/lib/date-range": { parseDateParam: () => undefined, exclusiveDateEnd: () => undefined },
  });

  const response = await route.GET(new Request("http://localhost/api/guestlist/export?event=event-1"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "text/csv; charset=utf-8");

  const reader = response.body.getReader();
  const header = await reader.read();
  assert.match(new TextDecoder().decode(header.value), /First name.*Last name/);
  const nextChunk = reader.read();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(queryStarted, true);

  resolveRows([]);
  assert.equal((await nextChunk).done, true);
});
