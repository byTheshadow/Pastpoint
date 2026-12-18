import { db } from "@kernel/storage";
import type { WorldbookEntry } from "@kernel/models";

export const worldbookData = {
  list: () => db.getAll<WorldbookEntry>("worldbook_entries"),
  put: (entry: WorldbookEntry) => db.put("worldbook", "worldbook_entries", entry),
  delete: (id: string) => db.delete("worldbook", "worldbook_entries", id),
};
