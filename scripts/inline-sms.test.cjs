const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const code = ts.transpileModule(fs.readFileSync("src/apps/xifang/messageFormat.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText;
const mod = { exports: {} };
new Function("module", "exports", code)(mod, mod.exports);
const { playParts, insertSms, parsePlayFormat } = mod.exports;
test("SMS can be embedded between multiple passages", () => {
  assert.deepEqual(playParts("抬头。[短信]到了。[/短信] 转身。"), [
    { type: "text", text: "抬头。" }, { type: "sms", text: "到了。" }, { type: "text", text: " 转身。" }
  ]);
  assert.equal(playParts("[短信]一[/短信]又发来[短信]二[/短信]").filter(x => x.type === "sms").length, 2);
});
test("legacy SMS and out-of-character messages remain readable", () => {
  assert.deepEqual(playParts("[短信] 你好"), [{ type: "sms", text: "你好" }]);
  assert.deepEqual(parsePlayFormat("[皮下] 说明"), { isOoc: true, body: "说明" });
});
test("inserting wraps the selected text without losing surrounding prose", () => {
  assert.deepEqual(insertSms("他发来你好后离开", 3, 5), { text: "他发来[短信]你好[/短信]后离开", cursor: 9 });
});
