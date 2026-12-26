// Run with node scripts/test-personal-offline.mjs (no live services).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function handler(name, fetch) {
  const source = readFileSync(new URL("../supabase/functions/" + name + "/index.ts", import.meta.url), "utf8");
  const js = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext });
  let handle;
  const Deno = {
    env: { get: k => k === "SUPABASE_URL" ? "https://cloud.invalid" : "mock" },
    serve: fn => { handle = fn; },
  };
  new Function("Deno", "fetch", js)(Deno, fetch);
  return handle;
}

for (const mode of ["none", "broken", "disabled", "stop", "cap", "web"]) {
  const config = { offline_enabled: mode !== "disabled", payload_key: "test", cron_secret: "cron" };
  const outbox = [];
  let job, calls = 0, lookups = 0;
  const fetch = async (url, init = {}) => {
    const body = init.body && JSON.parse(init.body);
    const table = new URL(url).pathname.split("/").pop();
    const json = Response.json.bind(Response);
    if (table === "push_server_config") return json([config]);
    if (table === "push_jobs") {
      if (init.method === "POST") job = body[0];
      if (init.method === "PATCH") {
        if (url.includes("status=eq.pending") && job.status !== "pending") return json([]);
        Object.assign(job, body);
      }
      return json(job ? [job] : []);
    }
    if (table === "model") {
      calls++;
      return json({ candidates: [{ content: { parts: [{ text: "收到啦" }] } }] });
    }
    if (table === "push_outbox") {
      if (url.includes("pushGenerated") && url.includes("created_at=gte.")) return json(mode === "cap" ? Array(50).fill({}) : []);
      if (init.method === "POST") outbox.push(body[0]);
      if (init.method === "PATCH") Object.assign(outbox[0], body);
      return json(outbox.filter(x => !x.consumed_at));
    }
    if (table === "push_subscriptions") {
      lookups++;
      if (mode === "broken") throw Error("mock outage");
      return json(mode === "web" ? [{ endpoint: "https://web.invalid" }] : []);
    }
    throw Error("unexpected " + url);
  };
  const gateway = handler("ai-phone-push", fetch);
  const generate = handler("push-generate", fetch);
  const request = (action, data) => new Request("https://cloud.invalid/?action=" + action, {
    headers: { "x-ai-phone-service-key": "mock" },
    method: data ? "POST" : "GET", body: JSON.stringify(data),
  });
  const arm = await gateway(request("jobs", {
    triggerKey: "reply:s", kind: "reply_bailout", executeAt: new Date().toISOString(),
    payload: { request: { url: "https://mock.invalid/model", providerKind: "gemini", body: {} }, merge: { sessionId: "s" } },
  }));
  if (mode === "disabled") {
    assert.equal(arm.status, 409);
    assert.equal(job, undefined);
    continue;
  }
  assert.equal(arm.status, 200);
  assert.ok(job.payload.ct);
  if (mode === "stop") config.offline_enabled = false;
  for (let i = 0; i < 2; i++) await generate(request("", { token: "cron", jobId: job.id }));
  if (mode === "stop" || mode === "cap") {
    assert.equal(calls, 0);
    assert.equal(outbox.length, 0);
    continue;
  }
  assert.equal(job.status, "done", job.result_note);
  assert.equal(calls, 1);
  assert.equal(lookups, 1);
  config.offline_enabled = false;
  const read = async () => (await (await gateway(request("outbox"))).json()).entries;
  const register = await gateway(request("android-register", {}));
  const { token } = await register.json();
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  const probe = () => gateway(new Request("https://cloud.invalid/?action=android-inbox", {
    headers: { "x-inbox-token": token },
  }));
  assert.equal((await gateway(request("android-inbox"))).status, 401);
  const wrongToken = new Request("https://cloud.invalid/?action=android-inbox", {
    headers: { "x-inbox-token": "invalid" },
  });
  assert.equal((await gateway(wrongToken)).status, 401);
  assert.deepEqual(await (await probe()).json(), { latest: outbox[0].id });
  const entries = await read();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].raw_text, "收到啦");
  assert.equal(entries[0].session_id, "s");
  assert.equal((await gateway(request("outbox", { ids: [entries[0].id] }))).status, 200);
  assert.deepEqual(await read(), []);
  assert.deepEqual(await (await probe()).json(), { latest: "" });
}
console.log("Offline message checks passed");
