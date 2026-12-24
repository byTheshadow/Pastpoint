import type { EventBus } from "@kernel/events";
import { skinForRoom } from "@apps/xifang/play";
import { runRoomMemoryJob } from "@kernel/memoryJobs";
import { loadLlmConfig } from "@apps/settings/config";
import { xifangData } from "@apps/xifang/data";

export function registerMemoryListeners(bus: EventBus) {
  const handle: Parameters<EventBus["subscribe"]>[1] = async event => {
    if (event.type !== "xifang.reply.saved" && event.type !== "xifang.room.viewed") return;
    const [room, config] = await Promise.all([
      xifangData.getRoom(event.payload.roomId),
      loadLlmConfig(),
    ]);
    if (!room) throw new Error("整理来源已不存在");
    const skin = await skinForRoom(room, event.payload.skinId);
    if (!skin) throw new Error("整理来源已不存在");
    await runRoomMemoryJob(room, skin, config);
  };
  const offReply = bus.subscribe("xifang.reply.saved", handle, { retrySafe: true });
  const offView = bus.subscribe("xifang.room.viewed", handle, { retrySafe: true });
  return () => { offReply(); offView(); };
}
