import { db } from "./storage";
import { withResourceLock } from "./resourceLock";
import type { EventJournal, JournalEntry } from "./events";

export const eventJournal: EventJournal = {
  save: entry => db.put("kernel", "kernel_meta", { id: "event_pending_" + entry.event.id, ...entry }),
  remove: id => db.delete("kernel", "kernel_meta", "event_pending_" + id),
  list: () => db.prefixList<JournalEntry>("kernel_meta", "event_pending_"),
  get: id => db.get<JournalEntry>("kernel_meta", "event_pending_" + id),
  exclusive: (id, work) => withResourceLock("event_" + id, work),
};
export function journalOperation(entry: JournalEntry) {
  return { store: "kernel_meta" as const, put: { id: "event_pending_" + entry.event.id, ...entry } };
}