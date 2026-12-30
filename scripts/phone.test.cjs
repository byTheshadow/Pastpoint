const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const code = ts.transpileModule(fs.readFileSync("src/kernel/phone.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText;
const mod = { exports: {} };
new Function("require", "module", "exports", code)(name => {
  if (name === "./storage") return { db: {} };
  if (name === "./ids") return { createId: prefix => prefix + "_test" };
  throw Error(name);
}, mod, mod.exports);
const { phoneId, newPhone, canViewPhone, viewPhonePage, phoneKnowledge, canUnlockPhone, setPhoneAccess } = mod.exports;
const room = { id: "r1", leftSkinId: "a", rightSkinId: "b" };
function fixture() {
  const phone = newPhone(room, { id: "a" });
  phone.pages = [{ id: "p", app: "notes", title: "标题", text: "内容", private: true }];
  return phone;
}
test("phone identity includes room and owner", () => {
  assert.notEqual(phoneId("r1", "a"), phoneId("r2", "a"));
  assert.notEqual(phoneId("r1", "a"), phoneId("r1", "b"));
  assert.throws(() => newPhone(room, { id: "c" }));
});
test("private pages require a grant and discovery is separate", () => {
  const phone = fixture();
  assert.equal(canViewPhone(phone, "b", "p"), false);
  assert.throws(() => viewPhonePage(phone, "b", "p"));
  phone.grants = [{ viewerSkinId: "b", pageIds: ["p"] }];
  assert.equal(canViewPhone(phone, "b", "p"), true);
  assert.deepEqual(phoneKnowledge(phone, "b"), []);
  const seen = viewPhonePage(phone, "b", "p");
  assert.deepEqual(phoneKnowledge(seen, "b"), ["标题：内容"]);
  assert.deepEqual(phoneKnowledge(seen, "c"), []);
  assert.equal(viewPhonePage(seen, "b", "p").discoveries.length, 1);
  const revoked = { ...seen, grants: [] };
  assert.equal(canViewPhone(revoked, "b", "p"), false);
  assert.deepEqual(phoneKnowledge(revoked, "b"), ["标题：内容"]);
});

test("page sharing does not unlock the device, including legacy phones", () => {
  const phone = fixture();
  phone.grants = [{ viewerSkinId: "b", pageIds: ["p"] }];
  assert.equal(canUnlockPhone(phone, "a"), true);
  assert.equal(canUnlockPhone(phone, "b"), false);
  assert.equal(canViewPhone(phone, "b", "p"), true);
  assert.equal(canUnlockPhone(undefined, "b"), false);
  const unlocked = setPhoneAccess(phone, "b", true);
  assert.equal(canUnlockPhone(unlocked, "b"), true);
  assert.equal(canUnlockPhone(unlocked, "c"), false);
  assert.equal(canViewPhone(unlocked, "b", "missing"), false);
  const locked = setPhoneAccess(unlocked, "b", false);
  assert.equal(canUnlockPhone(locked, "b"), false);
  assert.equal(canViewPhone(locked, "b", "p"), false);
  assert.equal(canViewPhone(phone, "b", "p"), true);
});test("editing a viewed page preserves past knowledge and records the revised content only after viewing", () => {
  const phone = fixture();
  phone.grants = [{ viewerSkinId: "b", pageIds: ["p"] }];
  const seen = viewPhonePage(phone, "b", "p");
  const edited = { ...seen, pages: [{ ...seen.pages[0], text: "新内容" }], grants: [] };
  assert.deepEqual(phoneKnowledge(edited, "b"), ["标题：内容"]);
  assert.throws(() => viewPhonePage(edited, "b", "p"));
  const granted = { ...edited, grants: [{ viewerSkinId: "b", pageIds: ["p"] }] };
  const reread = viewPhonePage(granted, "b", "p");
  assert.deepEqual(phoneKnowledge(reread, "b"), ["标题：内容", "标题：新内容"]);
  assert.equal(viewPhonePage(reread, "b", "p").discoveries.length, 2);
});

test("character updates only its own phone and revokes stale page grants", () => {
  const phone = fixture();
  phone.grants = [{ viewerSkinId: "b", pageIds: ["p"] }];
  const apply = mod.exports.applyCharacterPhoneUpdates;
  assert.throws(() => apply(room, { id: "b" }, phone, [{ action: "edit", pageId: "p", text: "改" }]));
  assert.equal(apply(room, { id: "a" }, phone, [{ action: "edit", pageId: "foreign", text: "改" }]), undefined);
  const result = apply(room, { id: "a" }, phone, [{ action: "edit", pageId: "p", text: "新内容" }]);
  assert.equal(result.next.pages[0].text, "新内容");
  assert.equal(canViewPhone(result.next, "b", "p"), false);
  assert.deepEqual(result.updates, [{ action: "edit", app: "notes" }]);
  assert.equal(phone.pages[0].text, "内容");
});
test("character additions stay private and invalid actions are ignored", () => {
  const result = mod.exports.applyCharacterPhoneUpdates(room, { id: "a" }, undefined, [
    { action: "add", app: "messages", title: "短信", text: "到站了" },
    { action: "delete", pageId: "p" }
  ]);
  assert.equal(result.next.pages.length, 1);
  assert.equal(result.next.pages[0].private, true);
  assert.equal(canViewPhone(result.next, "b", result.next.pages[0].id), false);
  assert.deepEqual(result.updates, [{ action: "add", app: "messages" }]);
});
