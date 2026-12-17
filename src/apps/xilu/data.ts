import { db } from "@kernel/storage";
import type { PlayRecord } from "@kernel/models";

export const xiluData = {
  list: () => db.getAll<PlayRecord>("xilu_records"),
  put: (record: PlayRecord) => db.put("xilu", "xilu_records", record),
};
