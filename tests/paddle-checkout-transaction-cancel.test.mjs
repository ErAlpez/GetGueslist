import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const source = fs.readFileSync(path.join(root, "src/lib/payment-provider.ts"), "utf8");
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const loaded = { exports: {} };
const localRequire = (name) => name === "server-only" ? {} : createRequire(import.meta.url)(name);
new Function("require", "module", "exports", output)(localRequire, loaded, loaded.exports);

test("cancels the specified Paddle transaction using the configured environment", async (context) => {
  const previous = {
    apiKey: process.env.PADDLE_API_KEY,
    environment: process.env.PADDLE_ENVIRONMENT,
  };
  context.after(() => {
    if (previous.apiKey === undefined) delete process.env.PADDLE_API_KEY;
    else process.env.PADDLE_API_KEY = previous.apiKey;
    if (previous.environment === undefined) delete process.env.PADDLE_ENVIRONMENT;
    else process.env.PADDLE_ENVIRONMENT = previous.environment;
  });
  process.env.PADDLE_API_KEY = "test-api-key";
  process.env.PADDLE_ENVIRONMENT = "sandbox";

  const previousFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url: String(url), options };
    return new Response(JSON.stringify({ data: { id: "txn_0123456789abcdefghijklmnop", status: "canceled" } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  context.after(() => {
    globalThis.fetch = previousFetch;
  });

  await loaded.exports.cancelPaddleCheckoutTransaction("txn_0123456789abcdefghijklmnop");

  assert.equal(request.url, "https://sandbox-api.paddle.com/transactions/txn_0123456789abcdefghijklmnop");
  assert.equal(request.options.method, "PATCH");
  assert.equal(request.options.headers.Authorization, "Bearer test-api-key");
  assert.deepEqual(JSON.parse(request.options.body), { status: "canceled" });
  assert.ok(request.options.signal instanceof AbortSignal);
});
