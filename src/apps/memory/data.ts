import { db } from "@kernel/storage";
import type { MemoryNote } from "@kernel/models";

const APP = "memory" as const;

export const memoryData = {
  list: () => db.getAll<MemoryNote>("memory_notes"),
  put: (note: MemoryNote) => db.put(APP, "memory_notes", note),
  delete: (id: string) => db.delete(APP, "memory_notes", id),
};
