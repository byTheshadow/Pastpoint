import { db } from "@kernel/storage";
import type { InboxItem } from "@kernel/models";

export const messagesData = {
  list: () => db.getAll<InboxItem>("messages_inbox"),
  put: (item: InboxItem) => db.put("messages", "messages_inbox", item),
};
