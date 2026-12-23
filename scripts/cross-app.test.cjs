const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(relative, dependencies) {
  const source = fs.readFileSync(path.join(__dirname, "..", relative), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", code)(name => {
    if (!(name in dependencies)) throw new Error("Unexpected dependency " + name);
    return dependencies[name];
  }, module, module.exports);
  return module.exports;
}

test("acceptance commits application and trial together", async () => {
  const application = { id: "a", status: "pending", fromWriterId: "u", toWriterId: "w" };
  const commits = [];
  const db = {
    get: async () => application,
    atomic: async (...args) => { commits.push(args); },
  };
  const flow = load("src/apps/kuolie/flow.ts", {
    "@kernel/context": { kernel: { bus: { publish() {} } } },
    "@kernel/storage": { db },
    "@kernel/resourceLock": { withResourceLock: async (_, fn) => fn({ id: "l", token: "t" }) },
    "@kernel/ids": { createId: () => "trial" },
    "@kernel/rules": { trialEndsAt: () => "2099-01-01T00:00:00Z" },
    "@kernel/seed": { SEED_IDS: {} },
    "./data": { kuolieData: { listTrials: async () => [] } },
    "./generate": {},
  });
  await flow.acceptApplication(application);
  assert.equal(commits.length, 1);
  const [, writes, lease, expected] = commits[0];
  assert.equal(writes[0].put.status, "active");
  assert.equal(writes[1].put.applicationId, "a");
  assert.equal(expected.value, application);
  assert.equal(lease.token, "t");
});

test("private collection is idempotent on event replay", async () => {
  const save = { id: "s", roomId: "r", text: "正文", summary: "摘要", createdAt: "now" };
  let record;
  const db = {
    get: async store => store === "xifang_saves" ? save : store === "xifang_rooms" ? { relation: "相遇" } : record,
    atomic: async (_, writes) => { record = writes[0].put; },
  };
  const { registerXiluListeners } = load("src/apps/xilu/register.ts", {
    "@kernel/storage": { db },
    "@kernel/resourceLock": { withResourceLock: async (_, fn) => fn({ id: "l", token: "t" }) },
  });
  let handler;
  registerXiluListeners({ subscribe: (_, fn) => { handler = fn; } });
  const event = { type: "xifang.save.created", payload: { saveId: "s", roomId: "r" } };
  await handler(event);
  await handler(event);
  assert.equal(record.id, "record_s");
  assert.equal(record.excerpt, "正文");
  assert.equal(record.published, false);
});

test("memory failures pause automatic calls and manual retry clears the job", async () => {
  let job, calls = 0, failing = true;
  class LlmError extends Error { constructor(kind) { super(kind); this.kind = kind; } }
  class ResourceBusyError extends Error {}
  const db = {
    get: async () => job,
    atomic: async (_, writes) => { job = writes[0].put; },
  };
  const run = async () => { calls++; if (failing) throw new LlmError("config"); return true; };
  const { runRoomMemoryJob } = load("src/kernel/memoryJobs.ts", {
    "./storage": { db },
    "./memoryConsolidation": { consolidateRoom: run, flushRoomMemories: run },
    "./resourceLock": { ResourceBusyError },
    "./llm": { LlmError },
  });
  const room = { id: "room" };
  for (let i = 0; i < 3; i++) await assert.rejects(runRoomMemoryJob(room, {}, {}));
  assert.equal(job.failures, 3);
  await assert.rejects(runRoomMemoryJob(room, {}, {}));
  assert.equal(calls, 3);
  failing = false;
  db.atomic = async () => { job = undefined; };
  await runRoomMemoryJob(room, {}, {}, { flush: true, manual: true });
  assert.equal(job, undefined);
  assert.equal(calls, 4);
});
