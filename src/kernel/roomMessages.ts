import { db } from "./storage";
import type { RoomMessage } from "./models";

export function roomMessagePage(roomId: string, limit = 40, before?: RoomMessage) {
  const upper: IDBValidKey = before ? [roomId, before.createdAt, before.id] : [roomId, "\uffff"];
  const range = IDBKeyRange.bound([roomId, ""], upper, false, Boolean(before));
  return db.indexPage<RoomMessage>("xifang_messages", "room_time", range, Math.max(1, Math.min(limit, 200)));
}
