const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const at = "2026-01-01T00:00:00.000Z";
const names = ["kernel_writers", "kernel_skins", "worldbook_books", "worldbook_entries", "xifang_rooms", "xifang_messages", "settings_kv", "kernel_meta"];

function loadBackup(existing = {}) {
  const source = fs.readFileSync(path.join(__dirname, "../src/kernel/backup.ts"), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022 } }).outputText;
  const writes = [];
  const db = {
    open: async () => ({
      transaction: () => ({ objectStore: store => ({ getAll: () => {
        const req = { result: Object.values(existing[store] ?? {}) };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      } }) }),
    }),
    get: async (store, id) => existing[store]?.[id],
    getAll: async store => Object.values(existing[store] ?? {}),
    atomic: async (...args) => { writes.push(args); },
  };
  const module = { exports: {} };
  new Function("require", "module", "exports", code)((name) => {
    if (name === "./storage") return { STORE_OWNERS: Object.fromEntries(names.map(item => [item, item])), db };
    throw new Error("Unexpected dependency " + name);
  }, module, module.exports);
  return { ...module.exports, writes };
}

function completeDump() {
  return { app: "pastpoint", version: 1, exportedAt: at, stores: {
    settings_kv: [], kernel_meta: [],
    kernel_writers: [{ id: "w", kind: "simulated", cn: "写作者", bio: "简介",
      style: "简短", boundaries: [], createdAt: at }],
    kernel_skins: [{ id: "s", writerId: "w", name: "皮设" }],
    worldbook_books: [{ id: "b", title: "规则", scope: "global" }],
    worldbook_entries: [{ id: "e", bookId: "b", title: "规则", content: "内容",
      trigger: "always", scope: { kind: "global" }, keywords: [] }],
    xifang_rooms: [{ id: "r", kind: "play", status: "open", stage: "formal",
      leftSkinId: "s", rightSkinId: "deleted-skin", createdAt: at,
      skinSnapshots: { left: { id: "s", writerId: "w" }, right: { id: "deleted-skin", writerId: "old-writer" } } }],
    xifang_messages: [{ id: "m", roomId: "r", writerId: "w", skinId: "s",
      body: "一句戏文", createdAt: at, layer: "in-character" }],
  } };
}

test("backup rejects invalid dates and worldbook fields", () => {
  const { parseDump } = loadBackup();
  const badDate = completeDump();
  badDate.stores.xifang_messages[0].createdAt = "not a date";
  assert.throws(() => parseDump(badDate), /时间无效/);
  const badScope = completeDump();
  badScope.stores.worldbook_entries[0].scope = { kind: "unknown" };
  assert.throws(() => parseDump(badScope), /世界书词条无效/);
  const badSnapshot = completeDump();
  badSnapshot.stores.xifang_rooms[0].skinSnapshots.right.id = "wrong-skin";
  assert.throws(() => parseDump(badSnapshot), /皮设快照无效/);
});

test("replace checks critical references while accepting a room skin snapshot", async () => {
  const { importPastpoint, writes } = loadBackup();
  await importPastpoint(completeDump(), "replace");
  assert.equal(writes.length, 1);
  const orphan = completeDump();
  orphan.stores.xifang_messages[0].roomId = "missing";
  await assert.rejects(importPastpoint(orphan, "replace"), /引用缺失/);
  assert.equal(writes.length, 1);
});

test("merge can resolve references already in the local database", async () => {
  const { importPastpoint, writes } = loadBackup({ xifang_rooms: { r: { id: "r" } } });
  await importPastpoint({ app: "pastpoint", version: 1, exportedAt: at, stores: {
    xifang_messages: [{ id: "m", roomId: "r", writerId: "w", skinId: "s",
      body: "一句戏文", createdAt: at, layer: "in-character" }],
  } }, "merge");
  assert.equal(writes.length, 1);
});

test("exports exclude credentials and internal versions unless explicitly requested", async () => {
  const { exportPastpoint } = loadBackup({
    settings_kv: {
      api_key: { id: "api_key", value: "secret" },
      fb_api_key: { id: "fb_api_key", value: "secret" },
      gh_gist_token: { id: "gh_gist_token", value: "secret" },
      push_subscription: { id: "push_subscription", value: "secret" },
      api_model: { id: "api_model", value: "model" },
    },
    kernel_meta: { version: { id: "memory_data_version", value: 8 }, lease: { id: "lease_test" } },
  });
  const safe = await exportPastpoint();
  assert.deepEqual(safe.stores.settings_kv.map(row => row.id), ["api_model"]);
  assert.deepEqual(safe.stores.kernel_meta, []);
  assert.equal(safe.includesSecrets, false);
  const full = await exportPastpoint({ includeSecrets: true });
  assert.equal(full.stores.settings_kv.length, 5);
  assert.equal(full.includesSecrets, true);
});

test("restore ignores foreign memory versions and advances the local version", async () => {
  const { importPastpoint, writes } = loadBackup({ settings_kv: { api_key: { id: "api_key", value: "local" } } });
  const dump = completeDump();
  dump.stores.kernel_meta = [{ id: "memory_data_version", value: 999 }];
  await importPastpoint(dump, "replace");
  const [, operations, , , checks] = writes[0];
  assert.equal(operations.some(op => op.put?.id === "memory_data_version"), false);
  assert.equal(operations.some(op => op.put?.id === "api_key" && op.put.value === "local"), true);
  assert.equal(checks.bumpMemoryVersion, true);
});