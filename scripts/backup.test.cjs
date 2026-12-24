const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const at = "2026-01-01T00:00:00.000Z";
const names = ["kernel_writers", "kernel_skins", "worldbook_books", "worldbook_entries", "xifang_rooms", "xifang_messages"];

function loadBackup(existing = {}) {
  const source = fs.readFileSync(path.join(__dirname, "../src/kernel/backup.ts"), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022 } }).outputText;
  const writes = [];
  const db = {
    get: async (store, id) => existing[store]?.[id],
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
