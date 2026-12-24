const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function storage({ broadcastFails = false } = {}) {
  const source = fs.readFileSync(path.join(__dirname, "../src/kernel/storage.ts"), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const messages = [];
  const warnings = [];
  const module = { exports: {} };
  class BroadcastChannel {
    postMessage(value) {
      if (broadcastFails) throw new Error("channel closed");
      messages.push(value);
    }
  }
  vm.runInNewContext(code, {
    module, exports: module.exports,
    window: {}, BroadcastChannel,
    console: { warn: (...args) => warnings.push(args) },
  });

  const db = new module.exports.SandboxDB();
  db.open = async () => ({
    transaction() {
      const tx = { objectStore: () => ({ put() {} }) };
      queueMicrotask(() => tx.oncomplete());
      return tx;
    },
  });
  return { db, messages, warnings };
}

test("a throwing listener does not block a committed write or other observers", async () => {
  const { db, messages, warnings } = storage();
  let secondCalled = false;
  db.subscribe("kernel_meta", () => { throw new Error("bad observer"); });
  db.subscribe("kernel_meta", () => { secondCalled = true; });

  await db.put("kernel", "kernel_meta", { id: "test" });

  assert.equal(secondCalled, true);
  assert.deepEqual(messages.map(value => Array.from(value)), [["kernel_meta"]]);
  assert.equal(warnings.length, 1);
});

test("a failed broadcast does not block an atomic commit", async () => {
  const { db, warnings } = storage({ broadcastFails: true });
  await db.atomic("kernel", [{ store: "kernel_meta", put: { id: "test" } }]);
  assert.equal(warnings.length, 1);
});
