import { currentRelationship, scopedNotes, latestRelationship } from "./memoryAccess";
import { loadMemorySettings } from "./memorySettings";
import { db } from "./storage";
import { chatCompletions, type LlmConfig } from "./llm";
import type { MemoryNote, PlayRoom, Skin } from "./models";
import type { MemoryNoteId, RoomId } from "./ids";


const running = new Set<string>();

/** Consolidate bounded batches; stable IDs make retries idempotent. */
export async function consolidateRoom(room: PlayRoom, skin: Skin, config: LlmConfig, force = false) {
  if (running.has(room.id)) {
    if (force) throw new Error("正在整理记忆，请稍后重试");
    return false;
  }
  running.add(room.id);
  try {
    const settings = await loadMemorySettings();
    if (!force && !settings.enabled) return false;
    const checkpointId = "memory_cursor_" + room.id;
    const checkpoint = await db.get<{ id: string; time: string; messageId: string }>("kernel_meta", checkpointId);
    const lower: IDBValidKey = checkpoint ? [room.id, checkpoint.time, checkpoint.messageId] : [room.id, ""];
    const range = IDBKeyRange.bound(lower, [room.id, "\uffff"], Boolean(checkpoint), false);
    const pending = (await db.indexPage<import("./models").RoomMessage>(
      "xifang_messages", "room_time", range, 40, "next",
    )).filter(m => m.layer === "in-character");
    if (!pending.length) {
      const rows = await db.indexPage<import("./models").RoomMessage>("xifang_messages", "room_time", range, 40, "next");
      const last = rows.at(-1);
      if (last) await db.put("kernel", "kernel_meta", { id: checkpointId, time: last.createdAt, messageId: last.id });
      return Boolean(last);
    }
    const elapsed = Date.now() - Date.parse(pending[0].createdAt);
    if (!force && pending.length < settings.messageThreshold && !(pending.length >= 4 && elapsed >= settings.hours * 3600000)) return false;
    const batch = pending.slice(0, 20);
    const last = batch[batch.length - 1];
    const id = "auto_" + room.id + "_" + last.id;
    const writerId = skin.writerId;
    const [roomPrior, writerPrior] = await Promise.all([
      latestRelationship({ mode: "room", writerId, skinId: skin.id, roomId: room.id }),
      latestRelationship({ mode: "writer", writerId }),
    ]);
    const prior = { room: roomPrior, writer: writerPrior };
    const prompt = [
      { role: "system" as const, content: "整理以下戏文。仅根据原文，输出 JSON 对象，字段 event（本场事实摘要），emotion（本场角色情绪及原因），writer（写作者对这段创作的感受，明确区分戏内与皮下），relationship（对象，字段 familiarity、trust、willingness、affinity 为 0 到 100 的估计值，description 为有证据的文字描述，仅在有关系变化证据时填写）。另可填写 preferences 和 boundaries（字符串数组，仅提取用户明确表达且适用于本窗口的偏好与边界，禁止猜测；未明确则为空数组）。另可填写 writerRelationship（本我对用户的关系，结构同 relationship）。参考已有关系状态，缓慢更新，戏内情感可以影响作者感受，须区分来源。无证据的字段用空字符串。不要输出其他内容。" },
      { role: "user" as const, content: "已有关系：" + JSON.stringify({ room: prior.room && currentRelationship(prior.room), writer: prior.writer && currentRelationship(prior.writer) }) + "\n本段戏文：\n" + batch.map(m => (m.skinId === skin.id ? "对方皮设" : "用户皮设") + "：" + m.body).join("\n") },
    ];
    const raw = await chatCompletions(config, prompt, "memory");
    const parsed = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, "")) as Record<string, unknown>;
    if (typeof parsed.event !== "string" || !parsed.event.trim()) throw new Error("整理缺少事件摘要");
    const source = { roomId: room.id as RoomId, skinId: skin.id, partnerSkinId: room.leftSkinId === skin.id ? room.rightSkinId : room.leftSkinId,
      messageIds: batch.map(m => m.id), from: batch[0].createdAt, to: last.createdAt };
    const write = async (suffix: string, value: unknown, scope: "room" | "writer", kind: "event" | "emotion" | "reflection" | "preference" | "boundary") => {
      if (typeof value !== "string" || !value.trim()) return;
      const note: MemoryNote = { id: (id + suffix) as MemoryNoteId, skinId: skin.id, roomId: scope === "room" ? room.id : null,
        ownerWriterId: writerId, scope, kind, source, tag: kind === "boundary" ? "明确边界" : kind === "preference" ? "性格偏好" : "关键剧情", content: value.trim().slice(0, 1200),
        pinned: false, createdAt: new Date().toISOString() };
      await db.put("memory", "memory_notes", note);
    };
    for (const [field, kind] of [["preferences", "preference"], ["boundaries", "boundary"]] as const) {
      const values = parsed[field];
      if (Array.isArray(values)) {
        for (const [index, value] of values.slice(0, 5).entries()) await write("_" + field + "_" + index, value, "room", kind);
      }
    }
    await write("_emotion", parsed.emotion, "room", "emotion");
    await write("_writer", parsed.writer, "writer", "reflection");
    for (const scope of ["room", "writer"] as const) {
      const relationship = (scope === "room" ? parsed.relationship : parsed.writerRelationship) as Record<string, unknown> | undefined;
      if (!relationship || typeof relationship.description !== "string") continue;
      const keys = ["familiarity", "trust", "willingness", "affinity"] as const;
      if (!keys.every(k => typeof relationship[k] === "number" && Number.isFinite(relationship[k]))) continue;
      const clamp = (key: typeof keys[number]) => Math.max(0, Math.min(100, relationship[key] as number));
      await db.put("memory", "memory_notes", {
        id: id + "_relationship_" + scope, skinId: skin.id, roomId: scope === "room" ? room.id : null, ownerWriterId: writerId,
        scope, kind: "relationship", source, tag: "性格偏好",
        content: relationship.description.slice(0, 500), pinned: false, createdAt: new Date().toISOString(),
        relationship: { familiarity: clamp("familiarity"), trust: clamp("trust"),
          willingness: clamp("willingness"), affinity: clamp("affinity"),
          description: relationship.description.slice(0, 500) },
      });
    }
    // Commit the event last as the processed-message checkpoint.
    if (typeof parsed.event !== "string" || !parsed.event.trim()) throw new Error("整理缺少事件摘要");
    await write("_event", parsed.event, "room", "event");
    await db.put("kernel", "kernel_meta", { id: checkpointId, time: last.createdAt, messageId: last.id });
    return true;
  } finally {
    running.delete(room.id);
  }
}
/** Consolidate only new trial lines into the simulated writer's own memory. */
export async function consolidateTrial(trial: import("./models").KuolieTrial,
  writer: import("./models").Writer, config: LlmConfig) {
  const key = "trial_memory_cursor_" + trial.id;
  if (running.has(key)) return;
  running.add(key);
  try {
    const settings = await loadMemorySettings();
    if (!settings.enabled) return;
    const cursor = await db.get<{ id: string; count: number }>("kernel_meta", key);
    const pending = (trial.lines ?? []).slice(cursor?.count ?? 0);
    const age = pending.length ? Date.now() - Date.parse(pending[0].createdAt) : 0;
    if (pending.length < settings.messageThreshold && !(pending.length >= 4 && age >= settings.hours * 3600000)) return;
    const batch = pending.slice(0, 20);
    const raw = await chatCompletions(config, [
      { role: "system", content: "根据皮下聊天整理写作者的经历、明确偏好、边界与感受。输出 JSON 对象 {summary: 字符串}，只记录有证据的内容，区分推测。" },
      { role: "user", content: batch.map(m => (m.writerId === writer.id ? writer.cn : "用户") + "：" + m.body).join("\n") },
    ], "memory");
    const parsed = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, "")) as { summary?: unknown };
    if (typeof parsed.summary !== "string" || !parsed.summary.trim()) throw new Error("缺少皮下摘要");
    await db.put("memory", "memory_notes", {
      id: "trial_" + trial.id + "_" + batch.at(-1)!.id, skinId: "", roomId: null,
      ownerWriterId: writer.id, scope: "writer", kind: "event", tag: "关键剧情",
      content: parsed.summary.trim().slice(0, 1200), pinned: false,
      source: { trialId: trial.id, lineIds: batch.map(m => m.id), from: batch[0].createdAt, to: batch.at(-1)!.createdAt },
      createdAt: new Date().toISOString(),
    } as unknown as MemoryNote);
    await db.put("kernel", "kernel_meta", { id: key, count: (cursor?.count ?? 0) + batch.length });
  } finally { running.delete(key); }
}
/** Finish outstanding batches after an explicit save or end of a room. */
export async function flushRoomMemories(room: PlayRoom, skin: Skin, config: LlmConfig) {
  for (let i = 0; i < 3; i++) {
    if (!(await consolidateRoom(room, skin, config, true))) return true;
  }
  return false;
}

/** Preserve old summaries for inspection while excluding them from future prompts. */
export async function invalidateRoomMemories(room: PlayRoom, skin: Skin, write?: () => Promise<void>) {
  if (running.has(room.id)) throw new Error("正在整理记忆，请稍后重试");
  running.add(room.id);
  try {
    const [local, writer] = await Promise.all([
      scopedNotes({ mode: "room", writerId: skin.writerId, skinId: skin.id, roomId: room.id }),
      scopedNotes({ mode: "writer", writerId: skin.writerId }),
    ]);
    for (const note of [...local, ...writer.filter(n => n.source?.roomId === room.id)]) {
      if (note.source?.roomId !== room.id || note.status === "superseded") continue;
      await db.put("memory", "memory_notes", { ...note, status: "superseded" });
    }
    await db.delete("kernel", "kernel_meta", "memory_cursor_" + room.id);
    const revisionKey = "room_revision_" + room.id;
    const revision = await db.get<{ id: string; value: number }>("kernel_meta", revisionKey);
    await db.put("kernel", "kernel_meta", { id: revisionKey, value: (revision?.value ?? 0) + 1 });
    if (write) await write();
  } finally { running.delete(room.id); }
}
export async function changeTrialHistory(trialId: string, writerId: string, write: () => Promise<void>) {
  const key = "trial_memory_cursor_" + trialId;
  if (running.has(key)) throw new Error("正在整理皮下记忆，请稍后重试");
  running.add(key);
  try {
    const notes = await scopedNotes({ mode: "writer", writerId });
    for (const note of notes) {
      if (note.source?.trialId === trialId && note.status !== "superseded")
        await db.put("memory", "memory_notes", { ...note, status: "superseded" });
    }
    await db.delete("kernel", "kernel_meta", key);
    await write();
  } finally { running.delete(key); }
}