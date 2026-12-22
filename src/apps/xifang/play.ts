import { loadLlmConfig } from "@apps/settings/config";
import { memoryData } from "@apps/memory/data";
import { identity } from "@kernel/identity";
import { createId } from "@kernel/ids";
import type { MessageId, WriterId } from "@kernel/ids";
import { chatCompletions } from "@kernel/llm";
import type { PlayRoom, PlayScene, RoomMessage } from "@kernel/models";
import { buildPlayTurns, loadWorldbook } from "@kernel/prompt";
import { SEED_IDS } from "@kernel/seed";
import { xifangData } from "./data";

export type PlayQuote = { body: string; writerId: WriterId; name?: string };

export async function messagesForRoom(roomId: string) {
  const all = await xifangData.listMessages();
  return all
    .filter((row) => row.roomId === roomId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function sendOutOfCharacter(room: PlayRoom, body: string, quote?: PlayQuote) {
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
    quote,
  };
  await xifangData.putMessage(note);
}

export async function persistUserLine(room: PlayRoom, body: string, quote?: PlayQuote) {
  const text = body.trim();
  if (!text) return;
  const userMsg: RoomMessage = {
    id: createId<MessageId>("msg"),
    roomId: room.id,
    skinId: SEED_IDS.humanSkin,
    writerId: SEED_IDS.humanWriter,
    layer: "in-character",
    body: text,
    createdAt: new Date().toISOString(),
    quote,
  };
  await xifangData.putMessage(userMsg);
}

export async function requestReply(room: PlayRoom) {
  const humanSkinId = SEED_IDS.humanSkin;
  const otherSkinId = room.leftSkinId === humanSkinId ? room.rightSkinId : room.leftSkinId;
  const [other, human, world, notes] = await Promise.all([
    identity.getSkin(otherSkinId),
    identity.getSkin(humanSkinId),
    loadWorldbook(),
    memoryData.list(),
  ]);
  if (!other || !human) {
    throw new Error("这场的皮找不到了。");
  }

  const history = await messagesForRoom(room.id);
  const turns = buildPlayTurns(room, human, other, world, history, notes);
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

export async function sendInCharacter(room: PlayRoom, body: string, quote?: PlayQuote) {
  await persistUserLine(room, body, quote);
  await requestReply(room);
}

export async function appendScene(room: PlayRoom, title: string, note: string): Promise<PlayRoom> {
  const scene: PlayScene = {
    id: createId("scn"),
    title: title.trim() || "新的一幕",
    note: note.trim(),
    createdAt: new Date().toISOString(),
  };
  const next: PlayRoom = {
    ...room,
    scenes: [...(room.scenes ?? []), scene],
  };
  await xifangData.putRoom(next);
  return next;
}

export async function rerollLastInCharacter(room: PlayRoom, messageId: string) {
  const history = await messagesForRoom(room.id);
  const last = history.find((row) => row.id === messageId);
  if (!last || last.layer !== "in-character" || last.skinId === SEED_IDS.humanSkin) {
    throw new Error("还没有可重来的戏文。");
  }
  await xifangData.deleteMessage(last.id);
  await requestReply(room);
}
