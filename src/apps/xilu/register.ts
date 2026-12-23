import type { EventBus } from "@kernel/events";
import type { RecordId } from "@kernel/ids";
import type { PlayRecord, PlayRoom, RoomSave } from "@kernel/models";
import { db } from "@kernel/storage";
import { withResourceLock } from "@kernel/resourceLock";

export function registerXiluListeners(bus: EventBus) {
  bus.subscribe("xifang.save.created", event => {
    if (event.type !== "xifang.save.created") return;
    return withResourceLock("xilu_save_" + event.payload.saveId, async lease => {
      const save = await db.get<RoomSave>("xifang_saves", event.payload.saveId);
      if (!save) throw new Error("找不到存档。");
      const id = ("record_" + save.id) as RecordId;
      const previous = await db.get<PlayRecord>("xilu_records", id);
      const room = await db.get<PlayRoom>("xifang_rooms", save.roomId);
      const record: PlayRecord = {
        id, roomId: save.roomId, title: previous?.title ?? room?.relation ?? "对戏归档",
        excerpt: save.text ?? save.summary, published: previous?.published ?? false,
        createdAt: previous?.createdAt ?? save.createdAt,
      };
      await db.atomic("xilu", [{ store: "xilu_records", put: record }], lease,
        { store: "xilu_records", id, value: previous });
    });
  }, { retrySafe: true });
}
