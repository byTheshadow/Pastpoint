import { db } from "./storage";
import { SEED_IDS } from "./seed";
import type { RoomMessage } from "./models";

export function roomMessagePage(roomId: string, limit = 40, before?: RoomMessage) {
  const upper: IDBValidKey = before ? [roomId, before.createdAt, before.id] : [roomId, "\uffff"];
  const range = IDBKeyRange.bound([roomId, ""], upper, false, Boolean(before));
  return db.indexPage<RoomMessage>("xifang_messages", "room_time", range, Math.max(1, Math.min(limit, 200)));
}

/** Read at most one preview, stopping at the latest matching character line. */
export async function latestOtherRoomMessage(roomId: string, maxScan = 60): Promise<RoomMessage[]> {
  const database = await db.open();
  const tx = database.transaction("xifang_messages", "readonly");
  const range = IDBKeyRange.bound([roomId, ""], [roomId, "\uffff"]);
  const request = tx.objectStore("xifang_messages").index("room_time").openCursor(range, "prev");
  return new Promise((resolve, reject) => {
    let scanned = 0;
    request.onerror = () => reject(request.error);
    tx.onabort = () => reject(tx.error ?? new Error("读取已中止"));
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) { resolve([]); return; }
      const row = cursor.value as RoomMessage;
      if (row.layer === "in-character" && row.writerId !== SEED_IDS.humanWriter) {
        resolve([row]); return;
      }
      if (++scanned >= Math.max(1, Math.min(maxScan, 200))) resolve([]);
      else cursor.continue();
    };
  });
}
