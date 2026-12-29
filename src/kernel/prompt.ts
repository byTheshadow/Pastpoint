import { currentRelationship } from "./memoryAccess";
import { GUIDANCE_DEFAULTS, type Guidance } from "./guidance";
import { db } from "./storage";
import { composeMirror, skinExtra } from "./skin";
import type {
  MemoryNote,
  PlayRoom,
  RoomMessage,
  Skin,
  WorldbookBook,
  WorldbookEntry,
  WorldbookPipe,
  WorldbookScope,
  Writer,
} from "./models";
import type { ChatTurn } from "./llm";
import { inspectPrompt } from "./promptAssembly";

export const IRON_LAWS = [
  "过点星里只有一个真人用户，其余写作者是模拟的。不要在戏文或试聊里自称 AI。",
  "皮上与皮下不混。对戏只出戏文；试聊是写作者本人在说话，不是皮。",
  "好友关系不等于戏内关系。镜中我是皮上人设，不是扩列时给人看的本人名片。",
  "对戏仅 1v1。约戏先试戏再正式场，用户也可自行开窗。试聊三天。",
].join("\n");

const SPECIAL_MESSAGE_RULES = [
  "引用内容是被引用的原话，结合当前发言理解。",
  "皮下备注属于写作者交流，不写进戏文。",
  "用 [短信]正文[/短信] 标记角色发给对方的戏内短信，可与戏文混排。",
].join("\n");

export function pipesForScope(scope: WorldbookScope): WorldbookPipe[] {
  if (scope.kind === "kuolie") return ["trial", "kuolie-feed"];
  if (scope.kind === "yuexi") return ["play", "yuexi-feed"];
  if (scope.kind === "skin" || scope.kind === "room") return ["play"];
  return ["play", "trial", "kuolie-feed", "yuexi-feed"];
}

/** Skin and room bindings only exist in in-character play. */
export function pipesForBook(scope: WorldbookScope, target?: { skinId?: string; roomId?: string }): WorldbookPipe[] {
  const pipes = pipesForScope(scope);
  return target?.skinId || target?.roomId ? pipes.filter(pipe => pipe === "play") : pipes;
}

export function entryPipes(entry: WorldbookEntry): WorldbookPipe[] {
  const legacyBound = entry.scope.kind === "skin" || entry.scope.kind === "room";
  const scope = legacyBound ? entry.scope : { kind: entry.bookScope ?? entry.scope.kind } as WorldbookScope;
  const allowed = pipesForBook(scope, entry.bookTarget);
  let selected = entry.pipes?.length ? entry.pipes : pipesForScope(scope);
  if (entry.bookScope && !legacyBound && entry.bookScope !== entry.scope.kind) {
    const oldDefaults = pipesForScope(entry.scope);
    if (selected.length === oldDefaults.length && oldDefaults.every(pipe => selected.includes(pipe))) {
      selected = pipesForScope(scope);
    }
  }
  return selected.filter(pipe => allowed.includes(pipe));
}

export function parseWorldbookKeywords(value: string) {
  return value.split(/[,，、\r\n]+/).map(word => word.trim()).filter(Boolean);
}

export async function loadWorldbook() {
  const [entries, books] = await Promise.all([
    db.getAll<WorldbookEntry>("worldbook_entries"),
    db.getAll<WorldbookBook>("worldbook_books"),
  ]);
  const live = new Map(books.filter(book => book.enabled).map(book => [book.id, book]));
  return entries.flatMap(entry => {
    const book = live.get(entry.bookId);
    return book ? [{ ...entry, bookTarget: book.target, bookScope: book.scope }] : [];
  });
}

/** The same bounded dialogue is used for activation and prompt history. */
export function dialogueWindow<T extends { body: string; layer?: string; quote?: { body: string } }>(lines: T[], limit = 16000): T[] {
  let remaining = Math.max(0, limit);
  const selected: T[] = [];
  for (const line of lines.filter(l => !l.layer || l.layer === "in-character").slice(-40).reverse()) {
    const size = line.body.length + Math.min(line.quote?.body.length ?? 0, 500);
    if (size > remaining) {
      // A long latest message must still reach the model and keyword matcher.
      if (!selected.length && remaining > Math.min(line.quote?.body.length ?? 0, 500)) {
        const bodyBudget = remaining - Math.min(line.quote?.body.length ?? 0, 500);
        selected.push({ ...line, body: line.body.slice(-bodyBudget) });
      }
      break;
    }
    remaining -= size;
    selected.push(line);
  }
  return selected.reverse();
}

/** Only recent dialogue text participates in keyword activation. */
export function keywordContext(lines: { body: string; layer?: string }[]) {
  return dialogueWindow(lines).slice(-6).map(line => line.body.slice(-1200)).join("\n");
}

export function keywordMatches(keyword: string, text: string) {
  const word = keyword.normalize("NFKC").trim().toLowerCase();
  if (!word) return false;
  const haystack = text.normalize("NFKC").toLowerCase();
  if (/^[a-z0-9_ -]+$/.test(word)) {
    const escaped = word.replace(/[.*+?^$\{\}()|[\]\\]/g, "\\$&");
    return new RegExp("(^|[^a-z0-9_])" + escaped + "($|[^a-z0-9_])").test(haystack);
  }
  return haystack.includes(word);
}

export function selectWorldbook(
  entries: WorldbookEntry[],
  pipe: WorldbookPipe,
  haystack = "",
  extra?: { skinId?: string; partnerSkinId?: string; roomId?: string },
) {
  const text = haystack.toLowerCase();
  return entries.filter((entry) => {
    if (!entry.enabled) return false;
    if (entry.bookScope === "kuolie" && pipe !== "trial" && pipe !== "kuolie-feed") return false;
    if (entry.bookScope === "yuexi" && pipe !== "play" && pipe !== "yuexi-feed") return false;
    if (entry.bookTarget?.skinId && entry.bookTarget.skinId !== extra?.skinId && entry.bookTarget.skinId !== extra?.partnerSkinId) return false;
    if (entry.bookTarget?.roomId && entry.bookTarget.roomId !== extra?.roomId) return false;
    if (!entryPipes(entry).includes(pipe)) return false;
    if (entry.scope.kind === "skin" && entry.scope.skinId !== extra?.skinId && entry.scope.skinId !== extra?.partnerSkinId) {
      return false;
    }
    if (entry.scope.kind === "room" && entry.scope.roomId !== extra?.roomId) {
      return false;
    }
    // For app scopes the current book is authoritative; older entries may
    // still carry the scope they had before the book was edited.
    if (!entry.bookScope && entry.scope.kind === "kuolie" && pipe !== "trial" && pipe !== "kuolie-feed") return false;
    if (!entry.bookScope && entry.scope.kind === "yuexi" && pipe !== "play" && pipe !== "yuexi-feed") return false;
    if (entry.trigger === "keyword") {
      if (!entry.keywords.length) return false;
      return entry.keywords.some(word => keywordMatches(word, text));
    }
    return true;
  });
}

export function fitWorldbook(entries: WorldbookEntry[], limit = 12000) {
  let remaining = Math.max(0, Math.min(12000, limit));
  const ordered = [...entries].sort((a, b) => Number(a.trigger === "keyword") - Number(b.trigger === "keyword") || a.id.localeCompare(b.id));
  return ordered.filter(entry => {
    const size = ("【" + entry.title + "】\n" + entry.content).length + 2;
    if (size > remaining) return false;
    remaining -= size;
    return true;
  });
}

export function worldbookBlock(entries: WorldbookEntry[]) {
  return fitWorldbook(entries).map(entry => "【" + entry.title + "】\n" + entry.content).join("\n\n");
}

export const PROMPT_CHAR_LIMIT = 32000;
const HISTORY_CHAR_LIMIT = 16000;
const HISTORY_RESERVE = 4000;

export class PromptBudgetError extends Error {
  constructor(message = "当前身份、指导词及必要内容超过输入预算，已停止请求。请缩短内容后重试；系统不会省略这些内容。") {
    super(message);
    this.name = "PromptBudgetError";
  }
}

type MemoryRow = { id: string; text: string; boundary: boolean };
const blockCost = (text: string) => text ? text.length + 1 : 0;
const memoryBlock = (rows: MemoryRow[]) => rows.length ? "「记忆」\n" + rows.map(row => row.text).join("\n") : "";

function fitHistory(turns: ChatTurn[], available: number) {
  let remaining = Math.max(0, Math.min(HISTORY_CHAR_LIMIT, available));
  const selected: ChatTurn[] = [];
  for (const turn of turns.slice(-40).reverse()) {
    if (turn.content.length > remaining) {
      if (!selected.length && remaining > 0) selected.push({ ...turn, content: turn.content.slice(-remaining) });
      break;
    }
    selected.push(turn);
    remaining -= turn.content.length;
  }
  return selected.reverse();
}

/** Required identity, guidance and task instructions are never shortened. */
function boundedPrompt(scene: string, requiredHead: string[], requiredTail: string[], matched: WorldbookEntry[],
  notes: MemoryRow[], history: ChatTurn[] = [], requiredTurns: ChatTurn[] = []) {
  const head = requiredHead.filter(Boolean).join("\n");
  const tail = requiredTail.filter(Boolean).join("\n");
  const requiredSystem = [head, tail].filter(Boolean).join("\n");
  const requiredCharacters = requiredSystem.length + requiredTurns.reduce((n, turn) => n + turn.content.length, 0);
  // The local target limits optional context. Required instructions and identity
  // may exceed it and are always sent in full.
  const budgetCharacters = Math.max(PROMPT_CHAR_LIMIT, requiredCharacters + HISTORY_RESERVE);
  const free = budgetCharacters - requiredCharacters;
  const latestMinimum = history.length ? Math.min(256, history.at(-1)!.content.length) : 0;
  if (free < latestMinimum || free < 0) throw new PromptBudgetError();
  // Explicit boundaries outrank worldbook and the preferred history window.
  let optionalRoom = free - latestMinimum;
  const selectedNotes: MemoryRow[] = [];
  const allCandidates = [...notes].sort((a, b) => Number(b.boundary) - Number(a.boundary));
  const candidates = allCandidates.slice(0, 20);
  const addNotes = (rows: MemoryRow[]) => {
    for (const row of rows) {
      const added = blockCost(memoryBlock([...selectedNotes, row])) - blockCost(memoryBlock(selectedNotes));
      if (added <= optionalRoom) { selectedNotes.push(row); optionalRoom -= added; }
    }
  };
  const boundaries = candidates.filter(row => row.boundary);
  addNotes(boundaries);
  if (boundaries.some(row => !selectedNotes.includes(row))) {
    throw new PromptBudgetError("明确边界与身份指导超出输入预算，已停止请求。请缩短相关内容后重试。");
  }
  const requiredWithBoundaries = requiredCharacters + blockCost(memoryBlock(selectedNotes));
  const extraHistoryReserve = history.length ? Math.min(HISTORY_RESERVE - latestMinimum, optionalRoom) : 0;
  optionalRoom -= extraHistoryReserve;
  const books = fitWorldbook(matched, Math.min(12000, Math.max(0, optionalRoom - 1)));
  optionalRoom -= blockCost(worldbookBlock(books));
  addNotes(candidates.filter(row => !row.boundary));
  const system = [head, worldbookBlock(books), memoryBlock(selectedNotes), tail].filter(Boolean).join("\n");
  const selectedHistory = fitHistory(history, budgetCharacters - system.length -
    requiredTurns.reduce((n, turn) => n + turn.content.length, 0));
  const trimmedHistoryCharacters = selectedHistory.length
    ? history.at(-selectedHistory.length)!.content.length - selectedHistory[0].content.length : 0;
  const turns: ChatTurn[] = [{ role: "system", content: system }, ...requiredTurns, ...selectedHistory];
  return inspectPrompt(scene, turns, books.map(book => book.id), selectedNotes.map(note => note.id),
    matched.filter(book => !books.includes(book)).map(book => book.id), {
      omittedMemoryIds: allCandidates.filter(note => !selectedNotes.includes(note)).map(note => note.id),
      omittedHistoryCount: history.length - selectedHistory.length,
      trimmedHistoryCharacters,
      budgetCharacters, requiredCharacters: requiredWithBoundaries,
    });
}

export function buildPlayTurns(
  room: PlayRoom,
  human: Skin,
  other: Skin,
  world: WorldbookEntry[],
  history: RoomMessage[],
  notes?: MemoryNote[],
  guidance: Guidance = GUIDANCE_DEFAULTS,
): ChatTurn[] {
  const haystack = keywordContext(history);
  const matched = selectWorldbook(world, "play", haystack, {
    skinId: other.id,
    partnerSkinId: human.id,
    roomId: room.id,
  });
  const mirror = composeMirror(other);
  const required = [
    guidance.global, guidance.play, guidance.style,
    `你扮演皮「${other.name}」的镜中我。`,
    mirror,
    skinExtra(other) ? `补充：${skinExtra(other)}` : "",
    `对方的皮是「${human.name}」。只知其皮上摘要：${composeMirror(human) || human.summary}`,
    `不要把「${other.name}」写作者本人的皮下生活写进戏文。约戏认识的人，本人要在聊天里慢慢被了解，不要一次摊开。`,
    `这一场目前是${room.stage === "try" ? "试戏" : "正式场"}，当场关系：${room.relation}。`,
    "通常续写这一条戏文，不替对方说话。以 [皮下] 开头的消息属于写作者交流。写作者可主动以 [皮下] 开头商量戏路、确认边界，避免频繁打断。皮下知识不得成为角色知识。",
    SPECIAL_MESSAGE_RULES,
    "场景说明只用于定位本场。",
    room.scenes?.length ? "当前幕：" + room.scenes.at(-1)!.title + "\n" + room.scenes.at(-1)!.note : "",
  ];

  const historyTurns: ChatTurn[] = [];
  for (const row of history.filter(row => row.layer === "in-character")) {
    const role = row.skinId === other.id ? "assistant" : "user";
    const name = row.skinId === other.id ? other.name : human.name;
    const quote = row.quote ? "引用：" + row.quote.body.slice(0, 500) + "\n" : "";
    historyTurns.push({ role, content: `${name}：${quote}${row.body}` });
  }
  const memoryRows: MemoryRow[] = (notes ?? []).filter(n => n.status !== "superseded" && n.scope !== "writer" &&
    (n.pinned || Boolean(n.kind)) && n.skinId === other.id && n.roomId === room.id).map(n => ({
      id: n.id, boundary: n.kind === "boundary",
      text: `${n.kind === "boundary" ? "明确边界" : n.tag}：${n.kind === "relationship"
        ? currentRelationship(n)?.description ?? n.content
        : n.kind === "boundary" ? n.content.trim() : n.content.trim().slice(0, 300)}`,
    }));
  return boundedPrompt("play", [IRON_LAWS], required, matched, memoryRows, historyTurns);
}

export function buildTrialTurns(
  me: Writer,
  other: Writer,
  world: WorldbookEntry[],
  lines: { writerId: string; body: string; quote?: { body: string } }[],
  notes: MemoryNote[] = [],
  guidance: Guidance = GUIDANCE_DEFAULTS,
): ChatTurn[] {
  const haystack = keywordContext(lines);
  const matched = selectWorldbook(world, "trial", haystack);
  const writerNotes = notes.filter(n => n.scope === "writer" && n.ownerWriterId === other.id && n.status !== "superseded");
  const required = [
    guidance.global, guidance.chat,
    `你在扩列试聊里扮演写作者「${other.cn}」本人，不是皮，不要用镜中我。`,
    other.bio,
    `文风：${other.style}。雷点：${other.boundaries.join("、") || "未写"}。`,
    `对方是「${me.cn}」。${me.bio}`,
    "只回一句皮下闲聊，短、克制。不要约戏、不要上皮。",
    "引用内容是被引用的原话，结合当前发言理解。",
  ];

  const historyTurns: ChatTurn[] = [];
  for (const row of lines) {
    const role = row.writerId === other.id ? "assistant" : "user";
    historyTurns.push({ role, content: (row.quote ? "引用：" + row.quote.body.slice(0, 500) + "\n" : "") + row.body });
  }
  const memoryRows: MemoryRow[] = writerNotes.map(n => ({
    id: n.id, boundary: n.kind === "boundary",
    text: "本我记忆（来源皮设 " + (n.source?.skinId ?? "") + "，窗口 " +
      (n.source?.roomId ?? n.source?.trialId ?? "") + "）：" +
      (n.kind === "relationship" ? currentRelationship(n)?.description ?? n.content :
        n.kind === "boundary" ? n.content : n.content.slice(0, 300)),
  }));
  return boundedPrompt("trial", [IRON_LAWS], required, matched, memoryRows, historyTurns);
}

export function buildFeedTurns(pipe: "kuolie-feed" | "yuexi-feed", world: WorldbookEntry[],
  context: string, instruction: string, user: string, guidance: Guidance = GUIDANCE_DEFAULTS,
  purpose?: "mirror"): ChatTurn[] {
  const matched = selectWorldbook(world, pipe, context);
  const extra = purpose === "mirror" ? "" : pipe === "kuolie-feed"
    ? "扩列生成的是写作者本人自介，不要写镜中我，不要写皮上人设。"
    : "约戏先生成写作者本人（不给应戏的人看），再生成镜中我（皮上人设，看人设只展示这个）。";
  const sceneGuidance = purpose === "mirror" || pipe === "yuexi-feed"
    ? [guidance.play, guidance.style] : [guidance.chat];
  return boundedPrompt(purpose ?? pipe, [IRON_LAWS], [extra, guidance.global, ...sceneGuidance, instruction],
    matched, [], [], [{ role: "user", content: user }]);
}

export function feedSystem(pipe: "kuolie-feed" | "yuexi-feed", world: WorldbookEntry[], context = "") {
  const books = selectWorldbook(world, pipe, context);
  const extra =
    pipe === "kuolie-feed"
      ? "扩列生成的是写作者本人自介，不要写镜中我，不要写皮上人设。"
      : "约戏先生成写作者本人（不给应戏的人看），再生成镜中我（皮上人设，看人设只展示这个）。";
  return [IRON_LAWS, worldbookBlock(books), extra].filter(Boolean).join("\n");
}
