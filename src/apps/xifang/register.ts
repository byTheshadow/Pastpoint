import { identity } from "@kernel/identity";
import { withResourceLock } from "@kernel/resourceLock";
import { db } from "@kernel/storage";
import { xifangData } from "./data";
import { createId } from "@kernel/ids";
import type { EventBus } from "@kernel/events";
import type { PlayRoom } from "@kernel/models";
import type { PostId, RoomId, SkinId } from "@kernel/ids";

export function registerXifangListeners(bus: EventBus) {
  bus.subscribe("yuexi.application.accepted", (event) => {
    if (event.type !== "yuexi.application.accepted") return;
    return openTryRoom(event.payload, bus);
  }, { retrySafe: true });
}

async function openTryRoom(
  payload: {
    postId: PostId;
    userSkinId: SkinId;
    partnerSkinId: SkinId;
    relation: string;
    stage?: "try" | "formal";
  },
  bus: EventBus,
) {
  return withResourceLock("open_post_" + payload.postId, async lease => {
    const rooms = await xifangData.listRooms();
    const existing = rooms.find(room => room.fromPostId === payload.postId);
    if (existing) return;

    const [left, right] = await Promise.all([identity.getSkin(payload.partnerSkinId), identity.getSkin(payload.userSkinId)]);
    if (!left || !right) throw new Error("找不到开场所需的皮设。");
    const room: PlayRoom = {
      skinSnapshots: { left, right },
      id: createId<RoomId>("rm"),
      kind: "play",
      userSkinId: payload.userSkinId,
      stage: payload.stage === "formal" ? "formal" : "try",
      leftSkinId: payload.partnerSkinId,
      rightSkinId: payload.userSkinId,
      relation: payload.relation,
      status: "open",
      fromPostId: payload.postId,
      createdAt: new Date().toISOString(),
    };
    await db.atomic("xifang", [{ store: "xifang_rooms", put: room }], lease);
    bus.publish("xifang", {
      type: "xifang.room.opened",
      source: "xifang",
      payload: { roomId: room.id, leftSkinId: room.leftSkinId, rightSkinId: room.rightSkinId },
    });
  });
}
