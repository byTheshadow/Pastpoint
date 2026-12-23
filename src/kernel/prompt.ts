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
].join("\n");

export function pipesForScope(scope: WorldbookScope): WorldbookPipe[] {
  if (scope.kind === "kuolie") return ["trial", "kuolie-feed"];
  if (scope.kind === "yuexi") return ["play", "yuexi-feed"];
  if (scope.kind === "skin" || scope.kind === "room") return ["play"];
  return ["play", "trial", "kuolie-feed", "yuexi-feed"];
}

export function entryPipes(entry: WorldbookEntry): WorldbookPipe[] {
  return entry.pipes?.length ? entry.pipes : pipesForScope(entry.scope);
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
export function dialogueWindow<T extends { body: string; layer?: string; quote?: { body: string } }>(lines: T[]): T[] {
  let remaining = 16000;
  const selected: T[] = [];
  for (const line of lines.filter(l => !l.layer || l.layer === "in-character").slice(-40).reverse()) {
    const size = line.body.length + Math.min(line.quote?.body.length ?? 0, 500);
    if (size > remaining) break;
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
    if (entry.scope.kind === "kuolie" && pipe !== "trial" && pipe !== "kuolie-feed") return false;
    if (entry.scope.kind === "yuexi" && pipe !== "play" && pipe !== "yuexi-feed") return false;
    if (entry.trigger === "keyword") {
      if (!entry.keywords.length) return false;
      return entry.keywords.some(word => keywordMatches(word, text));
    }
    return true;
  });
}

export function fitWorldbook(entries: WorldbookEntry[]) {
  let remaining = 12000;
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

function memoryPromptBlock(notes: MemoryNote[] | undefined, skinId: string, roomId: string) {
  if (!notes?.length) return "";
  const rows = notes
    .filter(
      (note) =>
        note.status !== "superseded" && note.scope !== "writer" && (note.pinned || Boolean(note.kind)) &&
        note.skinId === skinId &&
        note.roomId === roomId,
    )
    .slice(0, 20);
  if (!rows.length) return "";
  return (
    "「记忆」\n" +
    rows.map((note) => `${note.kind === "boundary" ? "明确边界" : note.tag}：${note.kind === "relationship" ? currentRelationship(note)?.description ?? note.content : note.content.trim().slice(0, 300)}`).filter(Boolean).join("\n")
  );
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
  const books = fitWorldbook(matched);
  const mirror = composeMirror(other);
  const system = [
    IRON_LAWS,
    worldbookBlock(books),
    memoryPromptBlock(notes, other.id, room.id),
    guidance.global, guidance.play, guidance.style,
    `你扮演皮「${other.name}」的镜中我。`,
    mirror,
    skinExtra(other) ? `补充：${skinExtra(other)}` : "",
    `对方的皮是「${human.name}」。只知其皮上摘要：${composeMirror(human) || human.summary}`,
    `不要把「${other.name}」写作者本人的皮下生活写进戏文。约戏认识的人，本人要在聊天里慢慢被了解，不要一次摊开。`,
    `这一场目前是${room.stage === "try" ? "试戏" : "正式场"}，当场关系：${room.relation}。`,
    "只输出这一条戏文，不要旁白，不要替对方说话。",
    SPECIAL_MESSAGE_RULES,
    "场景说明只用于定位本场。",
    room.scenes?.length ? "当前幕：" + room.scenes.at(-1)!.title + "\n" + room.scenes.at(-1)!.note : "",
  ]
    .filter(Boolean)
    .join("\n");

  const messages: ChatTurn[] = [{ role: "system", content: system }];
  for (const row of dialogueWindow(history)) {
    if (row.layer !== "in-character") continue;
    const role = row.skinId === other.id ? "assistant" : "user";
    const name = row.skinId === other.id ? other.name : human.name;
    const quote = row.quote ? "引用：" + row.quote.body.slice(0, 500) + "\n" : "";
    messages.push({ role, content: `${name}：${quote}${row.body}` });
  }
  const usedNotes = (notes ?? []).filter(n => n.status !== "superseded" && n.scope !== "writer" &&
    (n.pinned || Boolean(n.kind)) && n.skinId === other.id && n.roomId === room.id).slice(0, 20);
  return inspectPrompt("play", messages, books.map(b => b.id), usedNotes.map(n => n.id),
    matched.filter(b => !books.includes(b)).map(b => b.id));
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
  const books = fitWorldbook(matched);
  const writerNotes = notes.filter(n => n.scope === "writer" && n.ownerWriterId === other.id && n.status !== "superseded").slice(0, 20);
  const system = [
    IRON_LAWS,
    worldbookBlock(books),
    guidance.global, guidance.chat,
    ...writerNotes.map(n => "本我记忆（来源皮设 " + (n.source?.skinId ?? "") + "，窗口 " + (n.source?.roomId ?? n.source?.trialId ?? "") + "）：" + (n.kind === "relationship" ? currentRelationship(n)?.description ?? n.content : n.content)),
    `你在扩列试聊里扮演写作者「${other.cn}」本人，不是皮，不要用镜中我。`,
    other.bio,
    `文风：${other.style}。雷点：${other.boundaries.join("、") || "未写"}。`,
    `对方是「${me.cn}」。${me.bio}`,
    "只回一句皮下闲聊，短、克制。不要约戏、不要上皮。",
    "引用内容是被引用的原话，结合当前发言理解。",
  ]
    .filter(Boolean)
    .join("\n");

  const messages: ChatTurn[] = [{ role: "system", content: system }];
  for (const row of dialogueWindow(lines)) {
    const role = row.writerId === other.id ? "assistant" : "user";
    messages.push({ role, content: (row.quote ? "引用：" + row.quote.body.slice(0, 500) + "\n" : "") + row.body });
  }
  return inspectPrompt("trial", messages, books.map(b => b.id),
    writerNotes.map(n => n.id),
    matched.filter(b => !books.includes(b)).map(b => b.id));
}

export function buildFeedTurns(pipe: "kuolie-feed" | "yuexi-feed", world: WorldbookEntry[],
  context: string, instruction: string, user: string, guidance: Guidance = GUIDANCE_DEFAULTS,
  purpose?: "mirror"): ChatTurn[] {
  const matched = selectWorldbook(world, pipe, context);
  const books = fitWorldbook(matched);
  const turns: ChatTurn[] = [
    { role: "system", content: [purpose === "mirror" ? [IRON_LAWS, worldbookBlock(books)].filter(Boolean).join("\n") :
      feedSystem(pipe, books, context), guidance.global, instruction].filter(Boolean).join("\n") },
    { role: "user", content: user },
  ];
  return inspectPrompt(purpose ?? pipe, turns, books.map(b => b.id), [], matched.filter(b => !books.includes(b)).map(b => b.id));
}

export function feedSystem(pipe: "kuolie-feed" | "yuexi-feed", world: WorldbookEntry[], context = "") {
  const books = selectWorldbook(world, pipe, context);
  const extra =
    pipe === "kuolie-feed"
      ? "扩列生成的是写作者本人自介，不要写镜中我，不要写皮上人设。"
      : "约戏先生成写作者本人（不给应戏的人看），再生成镜中我（皮上人设，看人设只展示这个）。";
  return [IRON_LAWS, worldbookBlock(books), extra].filter(Boolean).join("\n");
}
