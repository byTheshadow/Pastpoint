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

export const IRON_LAWS = [
  "过点星里只有一个真人用户，其余写作者是模拟的。不要在戏文或试聊里自称 AI。",
  "皮上与皮下不混。对戏只出戏文；试聊是写作者本人在说话，不是皮。",
  "好友关系不等于戏内关系。镜中我是皮上人设，不是扩列时给人看的本人名片。",
  "对戏仅 1v1。先试戏再正式场。试聊三天。",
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
  const live = new Set(books.filter((book) => book.enabled).map((book) => book.id));
  return entries.filter((entry) => entry.bookId && live.has(entry.bookId));
}

export function selectWorldbook(
  entries: WorldbookEntry[],
  pipe: WorldbookPipe,
  haystack = "",
  extra?: { skinId?: string; roomId?: string },
) {
  const text = haystack.toLowerCase();
  return entries.filter((entry) => {
    if (!entry.enabled) return false;
    if (!entryPipes(entry).includes(pipe)) return false;
    if (entry.scope.kind === "skin" && extra?.skinId && entry.scope.skinId !== extra.skinId) {
      return false;
    }
    if (entry.scope.kind === "room" && extra?.roomId && entry.scope.roomId !== extra.roomId) {
      return false;
    }
    if (entry.scope.kind === "kuolie" && pipe !== "trial" && pipe !== "kuolie-feed") return false;
    if (entry.scope.kind === "yuexi" && pipe !== "play" && pipe !== "yuexi-feed") return false;
    if (entry.trigger === "keyword") {
      if (!entry.keywords.length) return false;
      return entry.keywords.some((word) => word && text.includes(word.toLowerCase()));
    }
    return true;
  });
}

export function worldbookBlock(entries: WorldbookEntry[]) {
  return entries
    .map((entry) => `【${entry.title}】\n${entry.content}`)
    .filter(Boolean)
    .join("\n\n");
}

function memoryPromptBlock(notes: MemoryNote[] | undefined, skinId: string, roomId: string) {
  if (!notes?.length) return "";
  const rows = notes
    .filter(
      (note) =>
        note.pinned &&
        note.skinId === skinId &&
        (note.roomId === roomId || note.roomId === null),
    )
    .slice(0, 8);
  if (!rows.length) return "";
  return (
    "「记忆」\n" +
    rows.map((note) => `${note.tag}：${note.content.trim()}`).filter(Boolean).join("\n")
  );
}

export function buildPlayTurns(
  room: PlayRoom,
  human: Skin,
  other: Skin,
  world: WorldbookEntry[],
  history: RoomMessage[],
  notes?: MemoryNote[],
): ChatTurn[] {
  const haystack = history.map((row) => row.body).join("\n");
  const books = selectWorldbook(world, "play", haystack, {
    skinId: other.id,
    roomId: room.id,
  });
  const mirror = composeMirror(other);
  const system = [
    IRON_LAWS,
    worldbookBlock(books),
    memoryPromptBlock(notes, other.id, room.id),
    `你扮演皮「${other.name}」的镜中我。`,
    mirror,
    skinExtra(other) ? `补充：${skinExtra(other)}` : "",
    `对方的皮是「${human.name}」。只知其皮上摘要：${composeMirror(human) || human.summary}`,
    `不要把「${other.name}」写作者本人的皮下生活写进戏文。约戏认识的人，本人要在聊天里慢慢被了解，不要一次摊开。`,
    `这一场目前是${room.stage === "try" ? "试戏" : "正式场"}，当场关系：${room.relation}。`,
    "只输出这一条戏文，不要旁白，不要替对方说话。",
    "历史里的皮下商量是写作者备注，不要写进戏文。",
  ]
    .filter(Boolean)
    .join("\n");

  const messages: ChatTurn[] = [{ role: "system", content: system }];
  for (const row of history) {
    if (row.layer !== "in-character") continue;
    const role = row.skinId === other.id ? "assistant" : "user";
    const name = row.skinId === other.id ? other.name : human.name;
    messages.push({ role, content: `${name}：${row.body}` });
  }
  return messages;
}

export function buildTrialTurns(
  me: Writer,
  other: Writer,
  world: WorldbookEntry[],
  lines: { writerId: string; body: string }[],
): ChatTurn[] {
  const haystack = lines.map((row) => row.body).join("\n");
  const books = selectWorldbook(world, "trial", haystack);
  const system = [
    IRON_LAWS,
    worldbookBlock(books),
    `你在扩列试聊里扮演写作者「${other.cn}」本人，不是皮，不要用镜中我。`,
    other.bio,
    `文风：${other.style}。雷点：${other.boundaries.join("、") || "未写"}。`,
    `对方是「${me.cn}」。${me.bio}`,
    "只回一句皮下闲聊，短、克制。不要约戏、不要上皮。",
  ]
    .filter(Boolean)
    .join("\n");

  const messages: ChatTurn[] = [{ role: "system", content: system }];
  for (const row of lines) {
    const role = row.writerId === other.id ? "assistant" : "user";
    messages.push({ role, content: row.body });
  }
  return messages;
}

export function feedSystem(pipe: "kuolie-feed" | "yuexi-feed", world: WorldbookEntry[]) {
  const books = selectWorldbook(world, pipe);
  const extra =
    pipe === "kuolie-feed"
      ? "扩列生成的是写作者本人自介，不要写镜中我，不要写皮上人设。"
      : "约戏先生成写作者本人（不给应戏的人看），再生成镜中我（皮上人设，看人设只展示这个）。";
  return [IRON_LAWS, worldbookBlock(books), extra].filter(Boolean).join("\n");
}
