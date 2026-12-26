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
  new Function("require", "module", "exports", code)(name => dependencies[name] ?? {}, module, module.exports);
  return module.exports;
}

function fixture(text) {
  const calls = [];
  const lease = { id: "lease_test", token: "token" };
  let n = 0;
  const deps = {
    "@kernel/resourceLock": { withResourceLock: async (name, work) => {
      calls.push(["lock", name]); return work(lease);
    } },
    "@kernel/storage": { db: { atomic: async (...args) => calls.push(["atomic", ...args]) } },
    "@kernel/ids": { createId: prefix => prefix + ++n },
    "@kernel/seed": { SEED_IDS: { humanWriter: "human" } },
    "@kernel/llm": { LlmError: Error, chatCompletions: async () => text },
    "@kernel/prompt": { buildFeedTurns: () => [], loadWorldbook: async () => [] },
    "@kernel/promptAssembly": { lastPromptInspection: () => undefined },
    "@kernel/guidance": { loadGuidance: async () => "" },
    "@apps/settings/config": { loadLlmConfig: async () => ({}) },
    "@apps/kuolie/faces": { FACE_IDS: ["chip"] },
    "@kernel/skin": { packSkinFields: value => value },
    "./data": {
      kuolieData: { listPosts: async () => [] },
      yuexiData: { listPosts: async () => [], capFeed: async () => {} },
    },
  };
  return { deps, calls, lease };
}

test("feed generation commits each batch with its lease and bounded card count", async () => {
  const kuolie = fixture(JSON.stringify(Array.from({ length: 8 }, (_, i) => ({
    cn: "writer" + i, bio: "bio", blurb: "intro", want: "chat",
  }))));
  await load("src/apps/kuolie/generate.ts", kuolie.deps).generateKuolieBatch();
  assert.deepEqual(kuolie.calls[0], ["lock", "generate_kuolie_feed"]);
  const commit = kuolie.calls.find(row => row[0] === "atomic");
  assert.equal(commit[1], "kernel");
  assert.equal(commit[2].length, 8);
  assert.equal(commit[3], kuolie.lease);
  for (let i = 0; i < 8; i += 2) {
    assert.equal(commit[2][i].store, "kernel_writers");
    assert.equal(commit[2][i+1].store, "kuolie_posts");
    assert.equal(commit[2][i+1].put.writerId, commit[2][i].put.id);
  }
  const yuexi = fixture(JSON.stringify(Array.from({ length: 8 }, (_, i) => ({
    cn: "writer" + i, skinName: "skin" + i, title: "title", premise: "premise",
  }))));
  await load("src/apps/yuexi/generate.ts", yuexi.deps).generateYuexiBatch();
  assert.deepEqual(yuexi.calls[0], ["lock", "generate_yuexi_feed"]);
  const yc = yuexi.calls.find(row => row[0] === "atomic");
  assert.equal(yc[2].length, 9);
  assert.equal(yc[3], yuexi.lease);
  for (let i = 0; i < 9; i += 3) {
    assert.equal(yc[2][i+1].put.writerId, yc[2][i].put.id);
    assert.equal(yc[2][i+2].put.skinId, yc[2][i+1].put.id);
  }
});

test("invalid model output leaves both feeds unchanged", async () => {
  for (const [file, method] of [
    ["src/apps/kuolie/generate.ts", "generateKuolieBatch"],
    ["src/apps/yuexi/generate.ts", "generateYuexiBatch"],
  ]) {
    const f = fixture("invalid");
    await assert.rejects(load(file, f.deps)[method]());
    assert.equal(f.calls.some(row => row[0] === "atomic"), false);
  }
});