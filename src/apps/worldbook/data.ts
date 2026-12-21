import { db } from "@kernel/storage";
import type { WorldbookBook, WorldbookEntry } from "@kernel/models";

const APP = "worldbook" as const;

export const worldbookData = {
  list: () => db.getAll<WorldbookEntry>("worldbook_entries"),
  put: (entry: WorldbookEntry) => db.put(APP, "worldbook_entries", entry),
  delete: (id: string) => db.delete(APP, "worldbook_entries", id),
  listBooks: () => db.getAll<WorldbookBook>("worldbook_books"),
  putBook: (book: WorldbookBook) => db.put(APP, "worldbook_books", book),
  async deleteBook(id: string) {
    const entries = await db.getAll<WorldbookEntry>("worldbook_entries");
    for (const entry of entries) {
      if (entry.bookId === id) await db.delete(APP, "worldbook_entries", entry.id);
    }
    await db.delete(APP, "worldbook_books", id);
  },
};
