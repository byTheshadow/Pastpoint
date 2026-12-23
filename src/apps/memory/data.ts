import { db } from "@kernel/storage";
import { dependentMemoryIds, memoryVersion } from "@kernel/memoryDependencies";
import type { MemoryNote } from "@kernel/models";

const APP = "memory" as const;

async function changeMemory(id: string, replacement?: MemoryNote) {
  const version = await memoryVersion();
  const original = await db.get<MemoryNote>("memory_notes", id);
  if (!original) return;
  const writerId = original.ownerWriterId ??
    (await db.get<{ writerId: string }>("kernel_skins", original.skinId))?.writerId;
  const candidates = await db.indexReduce<MemoryNote, MemoryNote[]>(
    "memory_notes", "skin", IDBKeyRange.only(original.skinId), [],
    (rows, n) => { rows.push(n); return rows; });
  if (writerId) {
    await db.indexReduce<MemoryNote, void>("memory_notes", "writer_scope",
      IDBKeyRange.only([writerId, "writer"]), undefined, (_, n) => { candidates.push(n); });
  }
  const affected = dependentMemoryIds(candidates, [id]);
  const ops: Parameters<typeof db.atomic>[1] = [];
  for (const note of candidates) {
    if (note.id !== id && affected.has(note.id) && note.status !== "superseded")
      ops.push({ store: "memory_notes", put: { ...note, status: "superseded" } });
  }
  if (replacement) ops.push({ store: "memory_notes", put: replacement });
  else ops.push({ store: "memory_notes", delete: id });
  await db.atomic(APP, ops, undefined, undefined, { memoryVersion: version, bumpMemoryVersion: true });
}

export const memoryData = {
  list: () => db.getAll<MemoryNote>("memory_notes"),
  put: (note: MemoryNote) => db.atomic(APP, [{ store: "memory_notes", put: note }],
    undefined, undefined, { bumpMemoryVersion: true }),
  correct: (note: MemoryNote) => changeMemory(note.id, note),
  delete: (id: string) => changeMemory(id),
};
