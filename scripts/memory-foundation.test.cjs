const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
globalThis.crypto ??= require("node:crypto").webcrypto;

// Execute TypeScript in memory without producing build artifacts.
function loadModule(relative) {
  const source = fs.readFileSync(path.join(__dirname, "..", relative), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  const localRequire = name => {
    if (name === "./storage") return { db: {} };
    if (name === "./memoryAccess") return loadModule("src/kernel/memoryAccess.ts");
    if (name === "./guidance") return loadModule("src/kernel/guidance.ts");
    if (name === "./promptAssembly") return loadModule("src/kernel/promptAssembly.ts");
    if (name === "./skin") return { composeMirror: skin => skin.summary || "", skinExtra: () => "" };
    throw new Error("Unexpected dependency: " + name);
  };
  new Function("require", "module", "exports", compiled)(localRequire, mod, mod.exports);
  return mod.exports;
}
const { mayReadMemory, rankMemories, currentRelationship } = loadModule("src/kernel/memoryAccess.ts");
const { EventBus } = loadModule("src/kernel/events.ts");
const base = { id: "n", skinId: "skin-a", roomId: "room-a", ownerWriterId: "writer-a",
  scope: "room", content: "记录", tag: "关键剧情", createdAt: "2026-01-01T00:00:00Z", pinned: false };
const room = { mode: "room", writerId: "writer-a", skinId: "skin-a", roomId: "room-a" };

test("room and writer memories are isolated", () => {
  assert.equal(mayReadMemory(base, room), true);
  assert.equal(mayReadMemory({ ...base, roomId: "room-b" }, room), false);
  assert.equal(mayReadMemory({ ...base, skinId: "skin-b" }, room), false);
  assert.equal(mayReadMemory({ ...base, scope: "writer", roomId: null }, room), false);
  assert.equal(mayReadMemory(base, { mode: "writer", writerId: "writer-a" }), false);
  assert.equal(mayReadMemory({ ...base, scope: "writer", roomId: null },
    { mode: "writer", writerId: "writer-a" }), true);
  assert.equal(mayReadMemory({ ...base, status: "superseded" }, room), false);
});
test("ranking caps at 20 and prioritizes explicit boundaries", () => {
  const notes = Array.from({ length: 30 }, (_, i) => ({ ...base, id: String(i) }));
  notes.push({ ...base, id: "boundary", kind: "boundary" });
  const ranked = rankMemories(notes, room, "");
  assert.equal(ranked.length, 20);
  assert.equal(ranked[0].id, "boundary");
});
test("affinity decays while familiarity and trust remain", () => {
  const note = { ...base, relationship: { familiarity: 80, trust: 70, willingness: 60, affinity: 90, description: "熟悉" } };
  const current = currentRelationship(note, Date.parse(base.createdAt) + 90 * 86400000);
  assert.equal(current.familiarity, 80);
  assert.equal(current.trust, 70);
  assert.ok(current.affinity < 90 && current.affinity > 0);
});
test("event publisher must match source", () => {
  const bus = new EventBus();
  assert.throws(() => bus.publish("kuolie", { type: "xifang.reply.saved", source: "xifang",
    payload: { roomId: "r", skinId: "s" } }));
  const event = bus.publish("xifang", { type: "xifang.reply.saved", source: "xifang",
    payload: { roomId: "r", skinId: "s" } });
  assert.equal(bus.drainDeadLetter()[0].id, event.id);
});
const { selectWorldbook, fitWorldbook } = loadModule("src/kernel/prompt.ts");
test("worldbook respects book targets, scope and keywords", () => {
  const entry = { id: "w", enabled: true, title: "规则", content: "内容",
    scope: { kind: "global" }, trigger: "keyword", keywords: ["雨"],
    bookTarget: { skinId: "a", roomId: "r" }, bookScope: "yuexi" };
  assert.equal(selectWorldbook([entry], "play", "下雨", { skinId: "a", roomId: "r" }).length, 1);
  assert.equal(selectWorldbook([entry], "play", "下雨", { skinId: "a", roomId: "other" }).length, 0);
  assert.equal(selectWorldbook([entry], "trial", "下雨", { skinId: "a", roomId: "r" }).length, 0);
  assert.equal(selectWorldbook([entry], "play", "晴天", { skinId: "a", roomId: "r" }).length, 0);
  assert.equal(selectWorldbook([entry], "play", "下雨", { skinId: "b", partnerSkinId: "a", roomId: "r" }).length, 1);
});
test("worldbook budget excludes oversized entries", () => {
  const small = { id: "s", title: "短", content: "规则" };
  assert.deepEqual(fitWorldbook([{ id: "l", title: "长", content: "x".repeat(13000) }, small]), [small]);
});
test("keywords ignore blank values and use recent in-character dialogue", () => {
  const { keywordContext, keywordMatches } = loadModule("src/kernel/prompt.ts");
  const context = keywordContext([{ body: "旧词", layer: "in-character" },
    ...Array.from({ length: 6 }, () => ({ body: "晴天", layer: "in-character" })),
    { body: "秘密", layer: "out-of-character" }]);
  assert.equal(keywordMatches("旧词", context), false);
  assert.equal(keywordMatches("秘密", context), false);
  assert.equal(keywordMatches("   ", context), false);
  assert.equal(keywordMatches(" Rain ", "heavy RAIN"), true);
  assert.equal(keywordMatches("art", "start"), false);
});
test("edited book scope takes precedence over an old entry app scope", () => {
  const { entryPipes } = loadModule("src/kernel/prompt.ts");
  const entry = { id: "old", enabled: true, title: "规则", content: "内容",
    bookScope: "global", scope: { kind: "kuolie" }, trigger: "always", keywords: [],
    pipes: ["trial", "kuolie-feed"] };
  assert.ok(entryPipes(entry).includes("play"));
  assert.equal(selectWorldbook([entry], "play").length, 1);
  assert.equal(selectWorldbook([{ ...entry, bookScope: "yuexi" }], "trial").length, 0);
  const custom = { ...entry, pipes: ["trial"] };
  assert.deepEqual(entryPipes(custom), ["trial"]);
  assert.equal(selectWorldbook([custom], "play").length, 0);
});
test("long latest dialogue remains available to the model and keyword matcher", () => {
  const { dialogueWindow, keywordContext, buildPlayTurns } = loadModule("src/kernel/prompt.ts");
  const body = "甲".repeat(16000) + "雨夜";
  const history = [{ skinId: "h", layer: "in-character", body }];
  const selected = dialogueWindow(history);
  assert.equal(selected.length, 1);
  assert.ok(selected[0].body.length <= 16000);
  assert.ok(selected[0].body.endsWith("雨夜"));
  assert.match(keywordContext(history), /雨夜/);
  const entry = { id: "rain", enabled: true, title: "雨", content: "雨天规则",
    scope: { kind: "global" }, trigger: "keyword", keywords: ["雨夜"] };
  const turns = buildPlayTurns({ id: "r", stage: "formal", relation: "初见" },
    { id: "h", name: "用户皮", summary: "" }, { id: "s", name: "对方皮", summary: "" }, [entry], history);
  assert.equal(turns.length, 2);
  assert.match(turns[0].content, /雨天规则/);
  assert.ok(turns[1].content.endsWith("雨夜"));
});
test("keyword parsing preserves phrases with spaces", () => {
  const { parseWorldbookKeywords, keywordMatches } = loadModule("src/kernel/prompt.ts");
  const keywords = parseWorldbookKeywords("New York、红 月\n海边");
  assert.deepEqual(keywords, ["New York", "红 月", "海边"]);
  assert.equal(keywords.some(word => keywordMatches(word, "York")), false);
  assert.equal(keywords.some(word => keywordMatches(word, "New York")), true);
});
test("event handlers are not automatically retried without opt-in", async () => {
  const bus = new EventBus();
  let calls = 0;
  bus.subscribe("xifang.reply.saved", async () => { calls++; throw new Error("failed"); });
  bus.publish("xifang", { type: "xifang.reply.saved", source: "xifang",
    payload: { roomId: "r", skinId: "s" } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  assert.equal(bus.drainDeadLetter().length, 1);
});
test("always entries precede keyword entries when budget is tight", () => {
  const { fitWorldbook } = loadModule("src/kernel/prompt.ts");
  const always = { id: "z", title: "规则", content: "x".repeat(10000), trigger: "always" };
  const keyword = { id: "a", title: "词", content: "x".repeat(4000), trigger: "keyword" };
  assert.deepEqual(fitWorldbook([keyword, always]), [always]);
});

test("durable events replay after a failed delivery", async () => {
  const entries = new Map();
  const journal = {
    save: async entry => { entries.set(entry.event.id, entry); },
    remove: async id => { entries.delete(id); },
    get: async id => entries.get(id),
    list: async () => [...entries.values()],
    exclusive: async (_id, work) => work(),
  };
  const bus = new EventBus(journal);
  let calls = 0;
  bus.subscribe("xifang.reply.saved", async () => { calls++; }, { retrySafe: true });
  const event = { id: "e", at: new Date().toISOString(), type: "xifang.reply.saved",
    source: "xifang", payload: { roomId: "r", skinId: "s" } };
  await journal.save({ event, attempts: 3 });
  await bus.resume();
  assert.equal(calls, 0);
  await bus.resume(true);
  assert.equal(calls, 1);
  assert.equal(entries.size, 0);
});

test("LLM requests honor cancellation and timeout without fallback", async () => {
  const { chatCompletions } = loadModule("src/kernel/llm.ts");
  const config = { baseUrl: "https://example.test", apiKey: "test", model: "test",
    fallback: { baseUrl: "https://backup.test", apiKey: "test", model: "test" } };
  const original = global.fetch;
  let calls = 0;
  global.fetch = (_url, { signal }) => new Promise((_, reject) => {
    calls++;
    const abort = () => reject(new Error("aborted"));
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
  try {
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(chatCompletions(config, [], "test", { signal: controller.signal }),
      error => error.kind === "cancelled");
    await assert.rejects(chatCompletions(config, [], "test", { timeoutMs: 10 }),
      error => error.kind === "timeout");
    assert.equal(calls, 2);
  } finally { global.fetch = original; }
});

test("LLM fallback only retries eligible HTTP responses", async () => {
  const { chatCompletions } = loadModule("src/kernel/llm.ts");
  const config = { baseUrl: "https://example.test", apiKey: "test", model: "test",
    fallback: { baseUrl: "https://backup.test", apiKey: "test", model: "test" } };
  const original = global.fetch;
  const urls = [];
  global.fetch = async url => {
    urls.push(url);
    return urls.length === 1 ? new Response("", { status: 503 })
      : new Response(JSON.stringify({ choices: [{ message: { content: " ok " } }] }), { status: 200 });
  };
  try {
    assert.equal(await chatCompletions(config, []), "ok");
    assert.deepEqual(urls, ["https://example.test/chat/completions", "https://backup.test/chat/completions"]);
  } finally { global.fetch = original; }
});

test("invalidating a memory follows transitive dependencies", () => {
  const { dependentMemoryIds } = loadModule("src/kernel/memoryDependencies.ts");
  const notes = [
    { id: "third", source: { memoryIds: ["second"] } },
    { id: "second", source: { memoryIds: ["first"] } },
    { id: "unrelated", source: { memoryIds: ["other"] } },
  ];
  assert.deepEqual([...dependentMemoryIds(notes, ["first"])].sort(), ["first", "second", "third"]);
});

test("feed prompts apply guidance, keyword selection and report omitted entries", () => {
  const { buildFeedTurns } = loadModule("src/kernel/prompt.ts");
  const { lastPromptInspection } = loadModule("src/kernel/promptAssembly.ts");
  // The inspector is module-local, so use the returned turns for assembly checks.
  const entry = { id: "rain", enabled: true, title: "雨", content: "雨天规则",
    scope: { kind: "global" }, trigger: "keyword", keywords: ["雨"] };
  const turns = buildFeedTurns("yuexi-feed", [entry], "雨夜", "输出 JSON", "生成招募",
    { global: "全局指导", chat: "", play: "", style: "" });
  assert.match(turns[0].content, /雨天规则/);
  assert.match(turns[0].content, /全局指导/);
  assert.equal(turns[1].content, "生成招募");
  assert.equal(lastPromptInspection(), undefined);
  const assembly = loadModule("src/kernel/promptAssembly.ts");
  assembly.inspectPrompt("trial", turns, ["rain"], [], ["large"]);
  assert.deepEqual(assembly.lastPromptInspection().omittedWorldIds, ["large"]);
});
test("old feed titles do not activate keyword rules for a new untargeted batch", () => {
  const { buildFeedTurns } = loadModule("src/kernel/prompt.ts");
  const entry = { id: "rain", enabled: true, title: "雨", content: "只适用于雨夜",
    scope: { kind: "global" }, trigger: "keyword", keywords: ["雨夜"] };
  const turns = buildFeedTurns("yuexi-feed", [entry], "", "生成招募", "已有标题：雨夜");
  assert.doesNotMatch(turns[0].content, /只适用于雨夜/);
  assert.match(turns[1].content, /已有标题：雨夜/);
});

test("trial prompts keep writer memories scoped and bound dialogue", () => {
  const { buildTrialTurns } = loadModule("src/kernel/prompt.ts");
  const writer = { id: "a", cn: "甲", bio: "", style: "", boundaries: [] };
  const lines = Array.from({ length: 50 }, (_, i) => ({ writerId: "a", body: "行" + i }));
  const notes = [
    { id: "ok", scope: "writer", ownerWriterId: "a", content: "本我记录" },
    { id: "no", scope: "room", ownerWriterId: "a", content: "不应混入" },
  ];
  const turns = buildTrialTurns({ ...writer, id: "human" }, writer, [], lines, notes);
  assert.match(turns[0].content, /本我记录/);
  assert.doesNotMatch(turns[0].content, /不应混入/);
  assert.equal(turns.length, 41);
});

test("mirror generation avoids the writer feed prohibition on skin creation", () => {
  const { buildFeedTurns } = loadModule("src/kernel/prompt.ts");
  const turns = buildFeedTurns("kuolie-feed", [], "", "生成镜中我", "写作者", undefined, "mirror");
  assert.match(turns[0].content, /生成镜中我/);
  assert.doesNotMatch(turns[0].content, /不要写镜中我/);
});

test("play prompt separates out-of-character messages and respects room boundaries", () => {
  const { buildPlayTurns } = loadModule("src/kernel/prompt.ts");
  const room = { id: "r", stage: "formal", relation: "初见" };
  const human = { id: "h", name: "用户皮", summary: "背景" };
  const other = { id: "s", name: "对方皮", summary: "背景" };
  const history = [
    { skinId: "h", layer: "in-character", body: "雨落在窗前" },
    { skinId: null, layer: "out-of-character", body: "私人备注" },
  ];
  const notes = [
    { id: "boundary", skinId: "s", roomId: "r", kind: "boundary", content: "尊重边界" },
    { id: "other-room", skinId: "s", roomId: "elsewhere", kind: "event", content: "别场秘密" },
  ];
  const turns = buildPlayTurns(room, human, other, [], history, notes);
  assert.match(turns[0].content, /尊重边界/);
  assert.doesNotMatch(JSON.stringify(turns), /私人备注|别场秘密/);
  assert.equal(turns.length, 2);
});

test("prompt budget preserves complete identity and guidance before optional content", () => {
  const { buildPlayTurns, PROMPT_CHAR_LIMIT } = loadModule("src/kernel/prompt.ts");
  const guidance = { global: "G".repeat(4000), chat: "", play: "P".repeat(4000), style: "S".repeat(4000) };
  const room = { id: "r", stage: "formal", relation: "初见" };
  const human = { id: "h", name: "用户皮", summary: "H".repeat(1200) };
  const other = { id: "s", name: "对方皮", summary: "I".repeat(5000) };
  const world = ["a", "b"].map(id => ({ id, enabled: true, title: id,
    content: "W".repeat(7000), scope: { kind: "global" }, trigger: "always", keywords: [] }));
  const history = Array.from({ length: 40 }, (_, i) => ({ skinId: "h", layer: "in-character",
    body: `第${i}条 ` + "D".repeat(550) }));
  const notes = [{ id: "boundary", skinId: "s", roomId: "r", kind: "boundary", content: "B".repeat(500) }];
  const turns = buildPlayTurns(room, human, other, world, history, notes, guidance);
  const contents = turns.map(turn => turn.content).join("");
  assert.ok(contents.length <= PROMPT_CHAR_LIMIT);
  for (const required of [guidance.global, guidance.play, guidance.style, human.summary, other.summary]) {
    assert.ok(turns[0].content.includes(required));
  }
  assert.ok(turns[0].content.includes(notes[0].content));
  assert.ok(turns.at(-1).content.includes("第39条"));
});

test("oversized required identity and guidance remain complete", () => {
  const { buildPlayTurns, buildFeedTurns } = loadModule("src/kernel/prompt.ts");
  const huge = "必".repeat(33000);
  const turns = buildPlayTurns({ id: "r", stage: "formal", relation: "初见" },
    { id: "h", name: "用户皮", summary: "背景" }, { id: "s", name: "对方皮", summary: huge },
    [], [], [], { global: huge, chat: "", play: "", style: "" });
  assert.ok(turns[0].content.split(huge).length >= 3);
  assert.equal(buildFeedTurns("kuolie-feed", [], "", "生成", huge)[1].content, huge);
});

test("each scene keeps its applicable guidance and identity in full", () => {
  const { buildTrialTurns, buildFeedTurns } = loadModule("src/kernel/prompt.ts");
  const guidance = { global: "全局指导".repeat(200), chat: "皮下指导".repeat(200),
    play: "对戏指导".repeat(200), style: "文风指导".repeat(200) };
  const me = { id: "human", cn: "用户", bio: "我的简介".repeat(100) };
  const other = { id: "sim", cn: "对方", bio: "对方简介".repeat(100), style: "慢", boundaries: [] };
  const trial = buildTrialTurns(me, other, [], [], [], guidance)[0].content;
  for (const text of [guidance.global, guidance.chat, me.bio, other.bio]) assert.ok(trial.includes(text));
  const kuolie = buildFeedTurns("kuolie-feed", [], "", "生成自介", "本次输入", guidance)[0].content;
  const yuexi = buildFeedTurns("yuexi-feed", [], "", "生成招募", "本次输入", guidance)[0].content;
  for (const text of [guidance.global, guidance.chat]) assert.ok(kuolie.includes(text));
  for (const text of [guidance.global, guidance.play, guidance.style]) assert.ok(yuexi.includes(text));
});

test("explicit boundaries take budget before the preferred history window", () => {
  const { buildPlayTurns, PROMPT_CHAR_LIMIT } = loadModule("src/kernel/prompt.ts");
  const boundary = "边界".repeat(1500);
  const turns = buildPlayTurns({ id: "r", stage: "formal", relation: "初见" },
    { id: "h", name: "用户皮", summary: "背景" }, { id: "s", name: "对方皮", summary: "背景" },
    [], [{ skinId: "h", layer: "in-character", body: "戏文".repeat(3000) }],
    [{ id: "boundary", kind: "boundary", skinId: "s", roomId: "r", content: boundary }],
    { global: "G".repeat(25000), chat: "", play: "", style: "" });
  assert.ok(turns[0].content.includes(boundary));
  assert.ok(turns.at(-1).content.includes("戏文"));
  assert.ok(turns.reduce((n, turn) => n + turn.content.length, 0) <= PROMPT_CHAR_LIMIT);
});

test("an explicit boundary is never silently dropped", () => {
  const { buildPlayTurns, PromptBudgetError } = loadModule("src/kernel/prompt.ts");
  assert.throws(() => buildPlayTurns({ id: "r", stage: "formal", relation: "初见" },
    { id: "h", name: "用户皮", summary: "背景" }, { id: "s", name: "对方皮", summary: "背景" },
    [], [{ skinId: "h", layer: "in-character", body: "继续" }],
    [{ id: "boundary", kind: "boundary", skinId: "s", roomId: "r", content: "不可越过".repeat(2000) }],
    { global: "G".repeat(30000), chat: "", play: "", style: "" }), PromptBudgetError);
});

test("LLM context errors explain capacity without retrying or exposing provider text", async () => {
  const { isContextLimitError, chatCompletions } = loadModule("src/kernel/llm.ts");
  assert.equal(isContextLimitError(400, '{"code":"context_length_exceeded"}'), true);
  assert.equal(isContextLimitError(422, "prompt is too long"), true);
  assert.equal(isContextLimitError(413, "request body too large"), false);
  assert.equal(isContextLimitError(401, "maximum context length"), false);
  const original = global.fetch;
  let calls = 0;
  global.fetch = async () => {
    calls++;
    return new Response('{"error":"context_length_exceeded secret"}', { status: 400 });
  };
  try {
    await assert.rejects(chatCompletions({
      baseUrl: "https://example.test", apiKey: "test", model: "test",
      fallback: { baseUrl: "https://backup.test", apiKey: "test", model: "test" }
    }, []), error => error.kind === "context" && !error.message.includes("secret"));
    assert.equal(calls, 1);
  } finally { global.fetch = original; }
});