import { db } from "@kernel/storage";
import type { PlayRoom, RoomMessage, RoomSave } from "@kernel/models";

const APP = "xifang" as const;

export const xifangData = {
  getRoom: (id: string) => db.get<PlayRoom>("xifang_rooms", id),
  listRooms: () => db.getAll<PlayRoom>("xifang_rooms"),
  listMessages: () => db.getAll<RoomMessage>("xifang_messages"),
  listSaves: () => db.getAll<RoomSave>("xifang_saves"),
  putRoom: (room: PlayRoom) => {
    if (room.kind !== "play") {
      throw new Error("首版只允许 1v1 对戏");
    }
    return db.put(APP, "xifang_rooms", room);
  },
  putMessage: (message: RoomMessage) => db.put(APP, "xifang_messages", message),
  deleteMessage: (id: string) => db.delete(APP, "xifang_messages", id),
  putSave: (save: RoomSave) => db.put(APP, "xifang_saves", save),
};

/** Read one room in reverse chronological order. */
export { roomMessagePage } from "@kernel/roomMessages";
