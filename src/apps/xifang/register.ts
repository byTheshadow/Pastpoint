import { identity } from "@kernel/identity";
import { xifangData } from "./data";
import { createId } from "@kernel/ids";
import type { EventBus } from "@kernel/events";
import type { PlayRoom } from "@kernel/models";
import type { PostId, RoomId, SkinId } from "@kernel/ids";

export function registerXifangListeners(bus: EventBus) {
  bus.subscribe("yuexi.application.accepted", (event) => {
    if (event.type !== "yuexi.application.accepted") return;
    return openTryRoom(event.payload, bus);
  });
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
  const rooms = await xifangData.listRooms();
  const existing = rooms.find(
    (room) =>
      room.fromPostId === payload.postId &&
      room.status === "open",
  );
  if (existing) return;

  const [left, right] = await Promise.all([identity.getSkin(payload.partnerSkinId), identity.getSkin(payload.userSkinId)]);
  const room: PlayRoom = {
    skinSnapshots: left && right ? { left, right } : undefined,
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
  await xifangData.putRoom(room);
  bus.publish("xifang", {
    type: "xifang.room.opened",
    source: "xifang",
    payload: {
      roomId: room.id,
      leftSkinId: room.leftSkinId,
      rightSkinId: room.rightSkinId,
    },
  });
}
