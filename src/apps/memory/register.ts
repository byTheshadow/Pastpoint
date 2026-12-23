import type { EventBus } from "@kernel/events";
import { identity } from "@kernel/identity";
import { consolidateRoom } from "@kernel/memoryConsolidation";
import { loadLlmConfig } from "@apps/settings/config";
import { xifangData } from "@apps/xifang/data";

export function registerMemoryListeners(bus: EventBus) {
  const handle: Parameters<EventBus["subscribe"]>[1] = async event => {
    if (event.type !== "xifang.reply.saved" && event.type !== "xifang.room.viewed") return;
    const [room, skin, config] = await Promise.all([
      xifangData.getRoom(event.payload.roomId),
      identity.getSkin(event.payload.skinId),
      loadLlmConfig(),
    ]);
    if (!room || !skin) throw new Error("整理来源已不存在");
    await consolidateRoom(room, skin, config);
  };
  const offReply = bus.subscribe("xifang.reply.saved", handle, { retrySafe: true });
  const offView = bus.subscribe("xifang.room.viewed", handle, { retrySafe: true });
  return () => { offReply(); offView(); };
}