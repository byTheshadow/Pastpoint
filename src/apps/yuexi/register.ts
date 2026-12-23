import type { EventBus } from "@kernel/events";
import { yuexiData } from "./data";

export function registerYuexiListeners(bus: EventBus) {
  bus.subscribe("xifang.room.promoted", (event) => {
    if (event.type !== "xifang.room.promoted") return;
    return markFormal(event.payload.fromPostId);
  }, { retrySafe: true });
}

async function markFormal(fromPostId: string | null) {
  if (!fromPostId) return;
  const applications = await yuexiData.listApplications();
  for (const row of applications) {
    if (row.postId !== fromPostId || row.status !== "trying") continue;
    await yuexiData.putApplication({ ...row, status: "formal" });
  }
}
