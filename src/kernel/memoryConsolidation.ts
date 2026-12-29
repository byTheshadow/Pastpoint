import { collectPending } from "./memoryQueue";
import { withResourceLock } from "./resourceLock";
import { dependentMemoryIds, memoryVersion } from "./memoryDependencies";
import type { StoreName } from "./storage";
import { currentRelationship, scopedNotes, latestRelationship } from "./memoryAccess";
import { loadMemorySettings } from "./memorySettings";
import { db } from "./storage";
import { chatCompletions, type LlmConfig } from "./llm";
import type { MemoryNote, PlayRoom, Skin } from "./models";
import type { MemoryNoteId, RoomId } from "./ids";


type Operation = { store: StoreName; put: { id: string } & Record<string, unknown> } | { store: StoreName; delete: string };

/** Fetch only in-character messages, paging past out-of-character traffic. */
export async function pendingRoomMessages(roomId: string) {
  const checkpoint = await db.get<{ id: string; time: string; messageId: string }>("kernel_meta", "memory_cursor_" + roomId);
  const readPage = (after?: import("./models").RoomMessage) => {
    const cursor = after ? { time: after.createdAt, messageId: after.id } : checkpoint;
    const lower: IDBValidKey = cursor ? [roomId, cursor.time, cursor.messageId] : [roomId, ""];
    const range = IDBKeyRange.bound(lower, [roomId, "\uffff"], Boolean(cursor), false);
    return db.indexPage<import("./models").RoomMessage>("xifang_messages", "room_time", range, 100, "next");
  };
  return collectPending(readPage, m => m.layer === "in-character", 40);
}
/** Consolidate bounded batches; stable IDs make retries idempotent. */
export async function consolidateRoom(room: PlayRoom, skin: Skin, config: LlmConfig, force = false) {
  return withResourceLock("room_" + room.id, async lease => {
    const version = await memoryVersion();
    const writes: Operation[] = [];
    const settings = await loadMemorySettings();
    if (!force && !settings.enabled) return false;
    const checkpointId = "memory_cursor_" + room.id;
    const { pending, last: scannedLast } = await pendingRoomMessages(room.id);
    if (!pending.length) {
      if (scannedLast) await db.atomic("kernel", [{ store: "kernel_meta", put: {
        id: checkpointId, time: scannedLast.createdAt, messageId: scannedLast.id,
      } }], lease);
      return Boolean(scannedLast);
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
      { role: "system" as const, content: "整理以下戏文。仅根据原文，输出 JSON 对象，字段 event（本场事实摘要），plotPoints（重要剧情节点字符串数组，写明发生的转折与后果），props（重要道具字符串数组，写明道具、归属、状态及变化，仅记录对剧情有影响的物品），emotion（本场角色情绪及原因），writer（写作者对这段创作的感受，明确区分戏内与皮下），relationship（对象，字段 familiarity、trust、willingness、affinity 为 0 到 100 的估计值，description 为有证据的文字描述，仅在有关系变化证据时填写）。另可填写 preferences 和 boundaries（字符串数组，仅提取用户明确表达且适用于本窗口的偏好与边界，禁止猜测；未明确则为空数组）。另可填写 writerRelationship（本我对用户的关系，结构同 relationship）。参考已有关系状态，缓慢更新，戏内情感可以影响作者感受，须区分来源。无证据的字段用空字符串。不要输出其他内容。" },
      { role: "user" as const, content: "已有关系：" + JSON.stringify({ room: prior.room && currentRelationship(prior.room), writer: prior.writer && currentRelationship(prior.writer) }) + "\n本段戏文：\n" + batch.map(m => (m.skinId === skin.id ? "对方皮设" : "用户皮设") + "：" + m.body).join("\n") },
    ];
    const raw = await chatCompletions(config, prompt, "memory");
    const parsed = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, "")) as Record<string, unknown>;
    if (typeof parsed.event !== "string" || !parsed.event.trim()) throw new Error("整理缺少事件摘要");
    const source = { roomId: room.id as RoomId, skinId: skin.id, partnerSkinId: room.leftSkinId === skin.id ? room.rightSkinId : room.leftSkinId,
      messageIds: batch.map(m => m.id), from: batch[0].createdAt, to: last.createdAt };
    const write = async (suffix: string, value: unknown, scope: "room" | "writer", kind: "event" | "plot-point" | "prop" | "emotion" | "reflection" | "preference" | "boundary") => {
      if (typeof value !== "string" || !value.trim()) return;
      const note: MemoryNote = { id: (id + suffix) as MemoryNoteId, skinId: skin.id, roomId: scope === "room" ? room.id : null,
        ownerWriterId: writerId, scope, kind, source, tag: kind === "plot-point" ? "重要节点" : kind === "prop" ? "重要道具" : kind === "boundary" ? "明确边界" : kind === "preference" ? "性格偏好" : "关键剧情", content: value.trim().slice(0, 1200),
        pinned: false, createdAt: new Date().toISOString() };
      writes.push({ store: "memory_notes", put: note });
    };
    for (const [field, kind] of [["preferences", "preference"], ["boundaries", "boundary"]] as const) {
      const values = parsed[field];
      if (Array.isArray(values)) {
        for (const [index, value] of values.slice(0, 5).entries()) await write("_" + field + "_" + index, value, "room", kind);
      }
    }
    for (const [field, kind] of [["plotPoints", "plot-point"], ["props", "prop"]] as const) {
      const values = parsed[field];
      if (Array.isArray(values)) for (const [index, value] of values.slice(0, 5).entries())
        await write("_" + field + "_" + index, value, "room", kind);
    }
    await write("_emotion", parsed.emotion, "room", "emotion");
    await write("_writer", parsed.writer, "writer", "reflection");
    // The writer receives a sourced summary of the scene, accessible in writer chat.
    await write("_writer_event", parsed.event, "writer", "event");
    for (const scope of ["room", "writer"] as const) {
      const relationship = (scope === "room" ? parsed.relationship : parsed.writerRelationship) as Record<string, unknown> | undefined;
      if (!relationship || typeof relationship.description !== "string") continue;
      const keys = ["familiarity", "trust", "willingness", "affinity"] as const;
      if (!keys.every(k => typeof relationship[k] === "number" && Number.isFinite(relationship[k]))) continue;
      const clamp = (key: typeof keys[number]) => Math.max(0, Math.min(100, relationship[key] as number));
      writes.push({ store: "memory_notes", put: {
        id: id + "_relationship_" + scope, skinId: skin.id, roomId: scope === "room" ? room.id : null, ownerWriterId: writerId,
        scope, kind: "relationship", source: { ...source, memoryIds: prior[scope] ? [prior[scope]!.id] : [] }, tag: "性格偏好",
        content: relationship.description.slice(0, 500), pinned: false, createdAt: new Date().toISOString(),
        relationship: { familiarity: clamp("familiarity"), trust: clamp("trust"),
          willingness: clamp("willingness"), affinity: clamp("affinity"),
          description: relationship.description.slice(0, 500) },
      } });
    }
    // Commit the event last as the processed-message checkpoint.
    if (typeof parsed.event !== "string" || !parsed.event.trim()) throw new Error("整理缺少事件摘要");
    await write("_event", parsed.event, "room", "event");
    writes.push({ store: "kernel_meta", put: { id: checkpointId, time: last.createdAt, messageId: last.id } });
    await db.atomic("kernel", writes, lease, undefined, { memoryVersion: version, bumpMemoryVersion: true });
    return true;
  });
}
/** Consolidate only new trial lines into the simulated writer's own memory. */
export async function consolidateTrial(trial: import("./models").KuolieTrial,
  writer: import("./models").Writer, config: LlmConfig, force = false) {
  const key = "trial_memory_cursor_" + trial.id;
  return withResourceLock(key, async lease => {
    const current = await db.get<import("./models").KuolieTrial>("kuolie_trials", trial.id);
    if (!current || JSON.stringify(current) !== JSON.stringify(trial)) return;
    const settings = await loadMemorySettings();
    if (!force && !settings.enabled) return false;
    const cursor = await db.get<{ id: string; count: number }>("kernel_meta", key);
    const pending = (trial.lines ?? []).slice(cursor?.count ?? 0);
    const age = pending.length ? Date.now() - Date.parse(pending[0].createdAt) : 0;
    if (!pending.length || (!force && pending.length < settings.messageThreshold && !(pending.length >= 4 && age >= settings.hours * 3600000))) return false;
    const batch = pending.slice(0, 20);
    const raw = await chatCompletions(config, [
      { role: "system", content: "根据皮下聊天整理写作者的经历、明确偏好、边界与感受。输出 JSON 对象 {summary: 字符串}，只记录有证据的内容，区分推测。" },
      { role: "user", content: batch.map(m => (m.writerId === writer.id ? writer.cn : "用户") + "：" + m.body).join("\n") },
    ], "memory");
    const parsed = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, "")) as { summary?: unknown };
    if (typeof parsed.summary !== "string" || !parsed.summary.trim()) throw new Error("缺少皮下摘要");
    const note = {
      id: "trial_" + trial.id + "_" + batch.at(-1)!.id, skinId: "", roomId: null,
      ownerWriterId: writer.id, scope: "writer", kind: "event", tag: "关键剧情",
      content: parsed.summary.trim().slice(0, 1200), pinned: false,
      source: { trialId: trial.id, lineIds: batch.map(m => m.id), from: batch[0].createdAt, to: batch.at(-1)!.createdAt },
      createdAt: new Date().toISOString(),
    } as unknown as MemoryNote;
    await db.atomic("kernel", [
      { store: "memory_notes", put: note },
      { store: "kernel_meta", put: { id: key, count: (cursor?.count ?? 0) + batch.length } },
    ], lease, { store: "kuolie_trials", id: trial.id, value: trial }, { bumpMemoryVersion: true });
    return true;
  });
}
/** Finish outstanding batches after an explicit save or end of a room. */
export async function flushRoomMemories(room: PlayRoom, skin: Skin, config: LlmConfig) {
  for (let i = 0; i < 3; i++) {
    if (!(await consolidateRoom(room, skin, config, true))) return true;
  }
  return false;
}

/** Invalidate derived records and update the source in one fenced transaction. */
export async function invalidateRoomMemories(room: PlayRoom, skin: Skin, change?: Operation | Operation[],
  expected?: { store: StoreName; id: string; value: unknown },
  checks?: Parameters<typeof db.atomic>[4]) {
  return withResourceLock("room_" + room.id, async lease => {
    const version = await memoryVersion();
    const [local, writer] = await Promise.all([
      scopedNotes({ mode: "room", writerId: skin.writerId, skinId: skin.id, roomId: room.id }),
      scopedNotes({ mode: "writer", writerId: skin.writerId }),
    ]);
    const writes: Operation[] = [];
    const candidates = [...local, ...writer];
    const affected = dependentMemoryIds(candidates, candidates.filter(n => n.source?.roomId === room.id).map(n => n.id));
    for (const note of candidates) {
      if (affected.has(note.id)) writes.push({ store: "memory_notes", put: { ...note, status: "superseded" } as MemoryNote });
    }
    const id = "room_revision_" + room.id;
    const revision = await db.get<{ value: number }>("kernel_meta", id);
    writes.push({ store: "kernel_meta", delete: "memory_cursor_" + room.id },
      { store: "kernel_meta", put: { id, value: (revision?.value ?? 0) + 1 } as { id: string } });
    if (change) writes.push(...(Array.isArray(change) ? change : [change]));
    await db.atomic("kernel", writes, lease, expected, { ...checks, memoryVersion: version, bumpMemoryVersion: true });
  });
}

export async function changeTrialHistory(trialId: string, writerId: string, trial: import("./models").KuolieTrial, previous: import("./models").KuolieTrial) {
  const key = "trial_memory_cursor_" + trialId;
  return withResourceLock(key, async lease => {
    const version = await memoryVersion();
    const notes = await scopedNotes({ mode: "writer", writerId });
    const affected = dependentMemoryIds(notes, notes.filter(n => n.source?.trialId === trialId).map(n => n.id));
    const writes: Operation[] = notes.filter(n => affected.has(n.id))
      .map(n => ({ store: "memory_notes", put: { ...n, status: "superseded" } as MemoryNote }));
    writes.push({ store: "kernel_meta", delete: key }, { store: "kuolie_trials", put: trial });
    await db.atomic("kernel", writes, lease, { store: "kuolie_trials", id: trialId, value: previous },
      { memoryVersion: version, bumpMemoryVersion: true });
  });
}

/** Trim display history while keeping the consolidation cursor aligned. */
export async function trimTrialHistory(previous: import("./models").KuolieTrial, limit: number) {
  return withResourceLock("trial_memory_cursor_" + previous.id, async lease => {
    const lines = previous.lines ?? [];
    const key = "trial_memory_cursor_" + previous.id;
    const cursor = await db.get<{ id: string; count: number }>("kernel_meta", key);
    const settings = await loadMemorySettings();
    const dropped = Math.min(Math.max(0, lines.length - limit), settings.enabled ? (cursor?.count ?? 0) : lines.length);
    if (!dropped) return previous;
    const next = { ...previous, lines: lines.slice(dropped) };
    await db.atomic("kernel", [
      { store: "kuolie_trials", put: next },
      { store: "kernel_meta", put: { id: key, count: Math.max(0, (cursor?.count ?? 0) - dropped) } },
    ], lease, { store: "kuolie_trials", id: previous.id, value: previous });
    return next;
  });
}
