import { chatCompletions } from "@kernel/llm";
import { loadLlmConfig } from "@apps/settings/config";
import { identity } from "@kernel/identity";
import { createId } from "@kernel/ids";
import type { MessageId } from "@kernel/ids";
import type { PlayRoom, RoomMessage } from "@kernel/models";
import { buildPlayTurns, loadWorldbook } from "@kernel/prompt";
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
    loadWorldbook(),
  ]);
  if (!other || !human) {
    throw new Error("这场的皮找不到了。");
  }

  const history = await messagesForRoom(room.id);
  const turns = buildPlayTurns(room, human, other, world, history);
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

export async function rerollLastInCharacter(room: PlayRoom) {
  const history = await messagesForRoom(room.id);
  const last = [...history].reverse().find((row) => row.layer === "in-character");
  if (!last || last.skinId === SEED_IDS.humanSkin) {
    throw new Error("还没有可重来的戏文。");
  }
  await xifangData.deleteMessage(last.id);
  const otherSkinId =
    room.leftSkinId === SEED_IDS.humanSkin ? room.rightSkinId : room.leftSkinId;
  const [other, human, world] = await Promise.all([
    identity.getSkin(otherSkinId),
    identity.getSkin(SEED_IDS.humanSkin),
    loadWorldbook(),
  ]);
  if (!other || !human) throw new Error("这场的皮找不到了。");
  const nextHistory = await messagesForRoom(room.id);
  const reply = await chatCompletions(
    await loadLlmConfig(),
    buildPlayTurns(room, human, other, world, nextHistory),
  );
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
