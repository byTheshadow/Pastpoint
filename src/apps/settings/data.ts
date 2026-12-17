import { db } from "@kernel/storage";

export const settingsData = {
  list: () => db.getAll<{ id: string; value: string }>("settings_kv"),
  put: (id: string, value: string) =>
    db.put("settings", "settings_kv", { id, value }),
};
