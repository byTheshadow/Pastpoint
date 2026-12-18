import { chatCompletions, type ChatTurn } from "@kernel/llm";
import { loadLlmConfig } from "@apps/settings/config";
import { identity } from "@kernel/identity";
import { db } from "@kernel/storage";
import { createId } from "@kernel/ids";
import type { MessageId } from "@kernel/ids";
import type { PlayRoom, RoomMessage, Skin, WorldbookEntry } from "@kernel/models";
import { xifangData } from "./data";
import { SEED_IDS } from "@kernel/seed";

export async function messagesForRoom(roomId: string) {
  const all = await xifangData.listMessages();
  return all
    .filter((row) => row.roomId === roomId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function sendOutOfCharacter(room: PlayRoom, body: string) {
  const text = body.trim();
  if (!text) return;
  const note: RoomMessage = {
    id: createId<MessageId>("msg"),
    roomId: room.id,
    skinId: null,
    writerId: SEED_IDS.humanWriter,
    layer: "out-of-character",
    body: text,
    createdAt: new Date().toISOString(),
  };
  await xifangData.putMessage(note);
}

export async function sendInCharacter(room: PlayRoom, body: string) {
  const text = body.trim();
  if (!text) return;

  const humanSkinId = SEED_IDS.humanSkin;
  const now = new Date().toISOString();
  const userMsg: RoomMessage = {
    id: createId<MessageId>("msg"),
    roomId: room.id,
    skinId: humanSkinId,
    writerId: SEED_IDS.humanWriter,
    layer: "in-character",
    body: text,
    createdAt: now,
  };
  await xifangData.putMessage(userMsg);

  const otherSkinId =
    room.leftSkinId === humanSkinId ? room.rightSkinId : room.leftSkinId;
  const [other, human, world] = await Promise.all([
    identity.getSkin(otherSkinId),
    identity.getSkin(humanSkinId),
    db.getAll<WorldbookEntry>("worldbook_entries"),
  ]);
  if (!other || !human) {
    throw new Error("这场的皮找不到了。");
  }

  const history = await messagesForRoom(room.id);
  const turns = buildTurns(room, human, other, world, history);
  const reply = await chatCompletions(await loadLlmConfig(), turns);

  await xifangData.putMessage({
    id: createId<MessageId>("msg"),
    roomId: room.id,
    skinId: other.id,
    writerId: other.writerId,
    layer: "in-character",
    body: reply,
    createdAt: new Date().toISOString(),
  });
}

function buildTurns(
  room: PlayRoom,
  human: Skin,
  other: Skin,
  world: WorldbookEntry[],
  history: RoomMessage[],
): ChatTurn[] {
  const global = world
    .filter((entry) => entry.enabled && entry.scope.kind === "global")
    .map((entry) => entry.content)
    .join("\n");

  const system = [
    global,
    `你在过点星里扮演皮「${other.name}」。`,
    other.summary,
    `口吻：${other.voice}`,
    `对方的皮是「${human.name}」。${human.summary}`,
    `这一场目前是${room.stage === "try" ? "试戏" : "正式场"}，当场关系：${room.relation}。`,
    "只输出这一条戏文，不要旁白自己是 AI，不要替对方说话。",
    "若历史里出现皮下商量，当作写作者之间的备注，不要把备注写进戏文。",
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
