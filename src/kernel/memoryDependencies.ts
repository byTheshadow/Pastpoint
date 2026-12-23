import { db } from "./storage";
import type { MemoryNote } from "./models";

export async function memoryVersion() {
  return (await db.get<{ value: number }>("kernel_meta", "memory_data_version"))?.value ?? 0;
}

/** Follow references to derived relationship records. */
export function dependentMemoryIds(notes: MemoryNote[], seeds: Iterable<string>) {
  const affected = new Set(seeds);
  let changed = true;
  while (changed) {
    changed = false;
    for (const note of notes) {
      if (!affected.has(note.id) && note.source?.memoryIds?.some(id => affected.has(id))) {
        affected.add(note.id); changed = true;
      }
    }
  }
  return affected;
}
