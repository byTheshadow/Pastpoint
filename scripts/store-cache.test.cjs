const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const code = ts.transpileModule(fs.readFileSync("src/kernel/storeCache.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText;
function fixture() {
  let notify;
  const reads = [];
  const db = {
    subscribe: (_store, fn) => { notify = fn; },
    getAll: () => new Promise((resolve, reject) => reads.push({ resolve, reject }))
  };
  const mod = { exports: {} };
  new Function("require", "module", "exports", code)(() => ({ db }), mod, mod.exports);
  return { ...mod.exports, reads, notify: () => notify() };
}
const settle = () => new Promise(resolve => setImmediate(resolve));
test("store subscribers share one read and refresh without hiding existing rows", async () => {
  const f = fixture();
  f.storeSnapshot("kernel_skins");
  const off = f.subscribeStore("kernel_skins", () => {});
  f.subscribeStore("kernel_skins", () => {});
  assert.equal(f.reads.length, 1);
  f.reads[0].resolve([{ id: "a" }]);
  await settle();
  f.notify();
  assert.equal(f.storeSnapshot("kernel_skins").status, "ready");
  assert.equal(f.storeSnapshot("kernel_skins").rows[0].id, "a");
  f.reads[1].resolve([{ id: "b" }]);
  await settle();
  assert.equal(f.storeSnapshot("kernel_skins").rows[0].id, "b");
  off();
});
test("a change during a read discards stale results and reloads", async () => {
  const f = fixture();
  f.subscribeStore("kernel_skins", () => {});
  f.notify();
  f.reads[0].resolve([{ id: "old" }]);
  await settle();
  assert.equal(f.reads.length, 2);
  f.reads[1].resolve([{ id: "new" }]);
  await settle();
  assert.equal(f.storeSnapshot("kernel_skins").rows[0].id, "new");
});
