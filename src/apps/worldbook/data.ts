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
    const operations: Parameters<typeof db.atomic>[1] = entries
      .filter(entry => entry.bookId === id)
      .map(entry => ({ store: "worldbook_entries", delete: entry.id }));
    operations.push({ store: "worldbook_books", delete: id });
    await db.atomic(APP, operations);
  },
};
