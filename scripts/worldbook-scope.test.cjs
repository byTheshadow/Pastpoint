const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const source = fs.readFileSync("src/kernel/prompt.ts", "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
new Function("require", "module", "exports", code)(() => ({}), mod, mod.exports);
const { pipesForBook, entryPipes, selectWorldbook } = mod.exports;
test("bound books only expose play when the scene supports it", () => {
  assert.deepEqual(pipesForBook({kind:"global"}, {skinId:"s"}), ["play"]);
  assert.deepEqual(pipesForBook({kind:"yuexi"}, {roomId:"r"}), ["play"]);
  assert.deepEqual(pipesForBook({kind:"kuolie"}, {skinId:"s"}), []);
  assert.deepEqual(pipesForBook({kind:"kuolie"}), ["trial","kuolie-feed"]);
});
test("stale and incompatible pipe selections cannot activate outside the book scope", () => {
  const entry = { id:"e", enabled:true, scope:{kind:"global"}, bookScope:"yuexi",
    bookTarget:{skinId:"s"}, pipes:["play","trial","yuexi-feed"], trigger:"always", keywords:[] };
  assert.deepEqual(entryPipes(entry), ["play"]);
  assert.equal(selectWorldbook([entry], "play", "", {skinId:"s"}).length, 1);
  assert.equal(selectWorldbook([entry], "yuexi-feed").length, 0);
  assert.equal(selectWorldbook([entry], "trial").length, 0);
});
