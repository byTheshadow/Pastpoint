const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

test("shared modal prevents duplicate confirmation while awaiting and permits retry after failure", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../src/ui/Modal.tsx"), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const refs = [];
  let refIndex = 0;
  const react = {
    useState: value => [value, () => {}],
    useRef: value => { const index = refIndex++; return refs[index] ??= { current: value }; },
    useEffect: () => {},
  };
  const jsx = (type, props) => ({ type, props });
  const module = { exports: {} };
  new Function("require", "module", "exports", code)(name => name === "react" ? react :
    name === "react/jsx-runtime" ? { jsx, jsxs: jsx } : {}, module, module.exports);
  let reject, calls = 0, closes = 0;
  const spec = { title: "test", confirmLabel: "confirm", onConfirm: () => {
    calls++; return new Promise((_, rejectPromise) => { reject = rejectPromise; });
  } };
  const tree = module.exports.Modal({ spec, onClose: () => closes++ });
  function findConfirm(node) {
    if (!node || typeof node !== "object") return;
    if (node.type === "button" && node.props.className === "pill pri") return node.props.onClick;
    for (const child of [node.props?.children].flat(Infinity)) {
      const result = findConfirm(child); if (result) return result;
    }
  }
  const click = findConfirm(tree);
  click(); click();
  assert.equal(calls, 1);
  reject(new Error("failed"));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(closes, 0);
  click();
  assert.equal(calls, 2);
  reject(new Error("failed again"));
  await new Promise(resolve => setImmediate(resolve));
});

function load(relative, dependencies) {
  const source = fs.readFileSync(path.join(__dirname, "..", relative), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", code)(name => dependencies[name] ?? {}, module, module.exports);
  return module.exports;
}

test("a committed recruitment wait can expire without pretending the application failed", async () => {
  let rooms = [];
  const { waitForRoom } = load("src/apps/yuexi/waitForRoom.ts", {
    "@apps/xifang/data": { xifangData: { listRooms: async () => rooms } },
  });
  assert.equal(await waitForRoom("post", 0), null);
  rooms = [{ id: "room", fromPostId: "post", status: "open" }];
  assert.equal((await waitForRoom("post", 0)).id, "room");
});

test("a saved room can still use its skin snapshot after the reusable skin is removed", async () => {
  const snapshot = { id: "skin", writerId: "writer", name: "旧皮设" };
  const { skinForRoom } = load("src/apps/xifang/play.ts", {
    "@kernel/identity": { identity: { getSkin: async () => undefined } },
  });
  assert.equal(await skinForRoom({ skinSnapshots: { left: snapshot } }, "skin"), snapshot);
});

test("archive validates the complete message snapshot, including old pages", async () => {
  const messages = Array.from({ length: 70 }, (_, i) => ({
    id: `m${i}`, roomId: "room", body: `line ${i}`, layer: "in-character",
    createdAt: new Date(2026, 0, 1, 0, 0, i).toISOString(),
  })).reverse();
  const room = { id: "room", leftSkinId: "skin", rightSkinId: "human", userSkinId: "human" };
  const skin = { id: "skin", writerId: "writer" };
  let atomicArgs;
  const { saveRoom } = load("src/apps/xifang/play.ts", {
    "@kernel/identity": { identity: { getSkin: async () => undefined } },
    "@kernel/seed": { SEED_IDS: { humanSkin: "human" } },
    "@kernel/memorySchedule": { scheduleRoomMemory: async () => {} },
    "@kernel/memoryJobs": { runRoomMemoryJob: async () => true },
    "@apps/settings/config": { loadLlmConfig: async () => ({}) },
    "@kernel/storage": { db: {
      get: async () => undefined,
      atomic: async (...args) => { atomicArgs = args; },
    } },
    "@kernel/memoryAccess": { scopedNotes: async () => [] },
    "@kernel/context": { kernel: { bus: { publishCommitted: async (_, __, commit) => commit({ event: { id: "event" } }) } } },
    "@kernel/eventJournal": { journalOperation: () => ({ store: "kernel_meta", put: { id: "event" } }) },
    "./data": {
      xifangData: { getRoom: async () => room },
      roomMessagePage: async (_, limit) => messages.slice(0, limit),
    },
  });
  const save = await saveRoom({ ...room, skinSnapshots: { left: skin } });
  assert.equal(save.text.split("\n\n").length, 70);
  assert.equal(atomicArgs[4].messageSnapshot.messages.length, 70);
  assert.equal(atomicArgs[4].messageSnapshot.messages[0].id, "m0");
  assert.equal(atomicArgs[3].value, room);
});

test("memory event uses the room snapshot when the live skin is gone", async () => {
  const room = { id: "room" }, skin = { id: "skin" };
  let handled;
  const { registerMemoryListeners } = load("src/apps/memory/register.ts", {
    "@apps/xifang/data": { xifangData: { getRoom: async () => room } },
    "@apps/xifang/play": { skinForRoom: async () => skin },
    "@apps/settings/config": { loadLlmConfig: async () => ({}) },
    "@kernel/memorySchedule": { scheduleRoomMemory: async () => {} },
    "@kernel/memoryJobs": { runRoomMemoryJob: async (actualRoom, actualSkin) => { handled = [actualRoom, actualSkin]; } },
  });
  const handlers = {};
  registerMemoryListeners({ subscribe: (type, handler) => { handlers[type] = handler; return () => {}; } });
  await handlers["xifang.reply.saved"]({ type: "xifang.reply.saved", payload: { roomId: "room", skinId: "skin" } });
  assert.deepEqual(handled, [room, skin]);
});
