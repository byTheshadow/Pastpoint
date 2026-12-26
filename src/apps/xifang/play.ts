import { journalOperation } from "@kernel/eventJournal";
import { scheduleRoomMemory } from "@kernel/memorySchedule";
import { withResourceLock } from "@kernel/resourceLock";
import { scopedNotes } from "@kernel/memoryAccess";
import { recordPromptUsage } from "@kernel/promptUsage";
import { lastPromptInspection } from "@kernel/promptAssembly";
import { loadMemorySettings } from "@kernel/memorySettings";
import { invalidateRoomMemories } from "@kernel/memoryConsolidation";
import { runRoomMemoryJob } from "@kernel/memoryJobs";
import { db } from "@kernel/storage";
import type { SaveId } from "@kernel/ids";
import type { RoomSave } from "@kernel/models";
import { loadGuidance } from "@kernel/guidance";
import { loadLlmConfig } from "@apps/settings/config";
import { readRoomMemories } from "@kernel/memoryAccess";
import { kernel } from "@kernel/context";
import { identity } from "@kernel/identity";
import { createId } from "@kernel/ids";
import type { MessageId, WriterId } from "@kernel/ids";
import { chatCompletions } from "@kernel/llm";
import type { PlayRoom, PlayScene, RoomMessage } from "@kernel/models";
import { buildPlayTurns, loadWorldbook } from "@kernel/prompt";
import { SEED_IDS } from "@kernel/seed";
import { roomMessagePage, xifangData } from "./data";

export function userSkinForRoom(room: PlayRoom) { return room.userSkinId ?? SEED_IDS.humanSkin; }

/** Keep an existing room usable after its reusable skin has been removed. */
export function skinForRoom(room: PlayRoom, skinId: string) {
  const snapshot = [room.skinSnapshots?.left, room.skinSnapshots?.right].find(skin => skin?.id === skinId);
  return snapshot ? Promise.resolve(snapshot) : identity.getSkin(skinId);
}

export type PlayQuote = { body: string; writerId: WriterId; name?: string };

async function putOpenRoomMessage(room: PlayRoom, message: RoomMessage) {
  const current = await xifangData.getRoom(room.id);
  if (!current || current.status !== "open") throw new Error("这一场已结束。");
  await db.atomic("xifang", [{ store: "xifang_messages", put: message }], undefined,
    { store: "xifang_rooms", id: room.id, value: current });
}

export async function messagesForRoom(roomId: string) {
  return (await roomMessagePage(roomId, 60)).reverse();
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
  await putOpenRoomMessage(room, note);
}

export async function persistUserLine(room: PlayRoom, body: string, quote?: PlayQuote) {
  const text = body.trim();
  if (!text) return;
  const userMsg: RoomMessage = {
    id: createId<MessageId>("msg"),
    roomId: room.id,
    skinId: userSkinForRoom(room),
    writerId: SEED_IDS.humanWriter,
    layer: "in-character",
    body: text,
    createdAt: new Date().toISOString(),
    quote,
  };
  await putOpenRoomMessage(room, userMsg);
  void scheduleRoomMemory(room.id).catch(error => console.warn("[memory] 整理调度失败", error));
}

export function requestReply(room: PlayRoom, replaceId?: string, signal?: AbortSignal) {
  return withResourceLock("generate_room_" + room.id, lease => generateReply(room, replaceId, lease, signal));
}
async function generateReply(room: PlayRoom, replaceId: string | undefined, lease: import("@kernel/resourceLock").Lease, signal?: AbortSignal) {
  if (room.status === "archived") throw new Error("这一场已经结束。");
  const humanSkinId = userSkinForRoom(room);
  const otherSkinId = room.leftSkinId === humanSkinId ? room.rightSkinId : room.leftSkinId;
  const [other, human, world] = await Promise.all([
    skinForRoom(room, otherSkinId),
    skinForRoom(room, humanSkinId),
    loadWorldbook(),

  ]);
  if (!other || !human) {
    throw new Error("这场的皮找不到了。");
  }

  const page = await messagesForRoom(room.id);
  const replaced = replaceId ? page.find(m => m.id === replaceId) : undefined;
  if (replaceId && (page.at(-1)?.id !== replaceId || replaced?.layer !== "in-character" ||
    replaced.skinId !== other.id)) throw new Error("只能重写最后一条对方消息。");
  if (replaceId && !replaced) throw new Error("找不到要重写的消息。");
  const history = replaced ? page.slice(0, page.indexOf(replaced)) : page;
  const notes = await readRoomMemories({ mode: "room", writerId: other.writerId, skinId: other.id, roomId: room.id }, history.slice(-3).map(m => m.body).join(" "));
  const snapshotOther = room.skinSnapshots ? (room.skinSnapshots.left.id === other.id ? room.skinSnapshots.left : room.skinSnapshots.right) : other;
  const snapshotHuman = room.skinSnapshots ? (room.skinSnapshots.left.id === human.id ? room.skinSnapshots.left : room.skinSnapshots.right) : human;
  const turns = buildPlayTurns(room, snapshotHuman, snapshotOther, world, history, notes, await loadGuidance());
  const inspection = lastPromptInspection();
  const reply = await chatCompletions(await loadLlmConfig(), turns, "play", { signal });
  const current = await xifangData.getRoom(room.id);
  if (!current || current.status !== "open") throw new Error("这一场已结束。");
  const latestPage = await messagesForRoom(room.id);
  if (JSON.stringify(latestPage) !== JSON.stringify(page)) throw new Error("对话已变化，请重新请求回复。");

  const replyId = replaced?.id ?? createId<MessageId>("msg");
  const message: RoomMessage = {
    id: replyId, roomId: room.id, skinId: other.id, writerId: other.writerId,
    layer: "in-character", body: reply, quote: replaced?.quote,
    createdAt: replaced?.createdAt ?? new Date().toISOString(),
  };
  await kernel.bus.publishCommitted("xifang", {
    type: "xifang.reply.saved", source: "xifang", payload: { roomId: room.id, skinId: other.id },
  }, async entry => {
    const changes = [{ store: "xifang_messages" as const, put: message }, journalOperation(entry)];
    if (replaceId) await invalidateRoomMemories(room, other, changes,
      { store: "xifang_rooms", id: room.id, value: current }, { extraLease: lease, messagePage: { roomId: room.id, messages: page } });
    else await db.atomic("kernel", changes, lease, { store: "xifang_rooms", id: room.id, value: current },
      { messagePage: { roomId: room.id, messages: page } });
  });
  if (inspection) await recordPromptUsage(replyId, inspection.scene, inspection.worldIds, inspection.memoryIds);

}

export async function sendInCharacter(room: PlayRoom, body: string, quote?: PlayQuote) {
  await persistUserLine(room, body, quote);
  await requestReply(room);
}

export async function appendScene(room: PlayRoom, title: string, note: string): Promise<PlayRoom> {
  const current = await xifangData.getRoom(room.id);
  if (!current || current.status !== "open") throw new Error("这一场已结束。");
  const scene: PlayScene = {
    id: createId("scn"),
    title: title.trim() || "新的一幕",
    note: note.trim(),
    createdAt: new Date().toISOString(),
  };
  const next: PlayRoom = {
    ...current,
    scenes: [...(current.scenes ?? []), scene],
  };
  await db.atomic("xifang", [{ store: "xifang_rooms", put: next }], undefined,
    { store: "xifang_rooms", id: room.id, value: current });
  void (async () => {
    const settings = await loadMemorySettings();
    if (!settings.enabled || !settings.onSceneEnd) return;
    const otherId = room.leftSkinId === userSkinForRoom(room) ? room.rightSkinId : room.leftSkinId;
    const other = await skinForRoom(room, otherId);
    if (other) await runRoomMemoryJob(room, other, await loadLlmConfig(), { flush: true });
  })().catch(error => console.warn("[memory] 分幕整理失败", error));
  return next;
}

export async function rerollLastInCharacter(room: PlayRoom, messageId: string) {
  const history = await messagesForRoom(room.id);
  const row = history.find(m => m.id === messageId);
  if (!row || history.at(-1)?.id !== messageId || row.layer !== "in-character" || row.skinId === userSkinForRoom(room))
    throw new Error("还没有可重来的戏文。");
  await requestReply(room, messageId);
}

export async function removeRoomMessage(room: PlayRoom, messageId: string) {
  const otherId = room.leftSkinId === userSkinForRoom(room) ? room.rightSkinId : room.leftSkinId;
  const other = await skinForRoom(room, otherId);
  if (!other) throw new Error("这场的皮找不到了。");
  await invalidateRoomMemories(room, other, { store: "xifang_messages", delete: messageId });
}

/** Save the consolidated summary; repeated saves of the same final message reuse the record. */
export async function saveRoom(room: PlayRoom, close = false): Promise<RoomSave | undefined> {
  const otherId = room.leftSkinId === userSkinForRoom(room) ? room.rightSkinId : room.leftSkinId;
  const other = await skinForRoom(room, otherId);
  if (!other) throw new Error("这场的皮找不到了。");
  let pending = false;
  try { pending = !(await runRoomMemoryJob(room, other, await loadLlmConfig(), { flush: true, manual: true })); }
  catch { pending = true; }
  const current = await xifangData.getRoom(room.id);
  if (!current) throw new Error("找不到这一场。");
  const page = await messagesForRoom(room.id);
  const latest = page.at(-1);
  if (!latest) {
    if (close) await db.atomic("xifang", [{ store: "xifang_rooms", put: { ...current, status: "archived" } }], undefined,
      { store: "xifang_rooms", id: room.id, value: current }, { messageSnapshot: { roomId: room.id, messages: [] } });
    return;
  }
  const revision = await db.get<{ value: number }>("kernel_meta", "room_revision_" + room.id);
  const id = ("save_" + room.id + "_" + latest.id + "_" + (revision?.value ?? 0)) as SaveId;
  const existing = await db.get<RoomSave>("xifang_saves", id);
  const notes = await scopedNotes({ mode: "room", writerId: other.writerId, skinId: other.id, roomId: room.id });
  const events = notes.filter(n => n.kind === "event" && n.status !== "superseded")
    .sort((a,b) => a.createdAt.localeCompare(b.createdAt)).slice(-20);
  const writerNotes = await scopedNotes({ mode: "writer", writerId: other.writerId });
  const collected: RoomMessage[] = [];
  let before: RoomMessage | undefined;
  while (true) {
    const batch = await roomMessagePage(room.id, 200, before);
    if (!batch.length) break;
    collected.push(...batch);
    before = batch.at(-1);
    if (batch.length < 200) break;
  }
  const finalRevision = await db.get<{ value: number }>("kernel_meta", "room_revision_" + room.id);
  if ((finalRevision?.value ?? 0) !== (revision?.value ?? 0)
    || JSON.stringify([...collected].slice(0, 60).reverse()) !== JSON.stringify(page)) {
    throw new Error("对话已变化，请重新存档。");
  }
  const save: RoomSave = {
    id, roomId: room.id, pending, summary: events.map(n => n.content).join("\n").slice(0, 6000),
    text: [...collected].reverse().filter(m => m.layer === "in-character").map(m => m.body).join("\n\n"),
    returned: writerNotes.some(n => n.source?.roomId === room.id && n.status !== "superseded"),
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  };
  await kernel.bus.publishCommitted("xifang", {
    type: "xifang.save.created", source: "xifang", payload: { saveId: save.id, roomId: room.id },
  }, entry => db.atomic("kernel", [
    { store: "xifang_saves", put: save },
    ...(close ? [{ store: "xifang_rooms" as const, put: { ...current, status: "archived" } }] : []),
    journalOperation(entry),
  ], undefined, { store: "xifang_rooms", id: room.id, value: current },
    { messageSnapshot: { roomId: room.id, messages: [...collected].reverse() } }));
  return save;
}

/** Remove the live window and its messages together. Saved records and memories remain. */
export async function deleteRoom(room: PlayRoom) {
  return withResourceLock("room_" + room.id, async lease => {
    const current = await xifangData.getRoom(room.id);
    if (!current) return;
    const messages: RoomMessage[] = [];
    let before: RoomMessage | undefined;
    while (true) {
      const page = await roomMessagePage(room.id, 200, before);
      messages.push(...page);
      if (page.length < 200) break;
      before = page.at(-1);
    }
    const operations: Parameters<typeof db.atomic>[1] = messages.map(message => ({
      store: "xifang_messages", delete: message.id,
    }));
    operations.push(
      { store: "xifang_rooms", delete: room.id },
      { store: "kernel_meta", delete: "memory_cursor_" + room.id },
      { store: "kernel_meta", delete: "memory_due_room_" + room.id },
      { store: "kernel_meta", delete: "memory_job_" + room.id },
    );
    await db.atomic("kernel", operations, lease, { store: "xifang_rooms", id: room.id, value: current },
      { messageSnapshot: { roomId: room.id, messages: messages.reverse() } });
  });
}
