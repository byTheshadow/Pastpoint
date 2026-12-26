import type { EventBus } from "@kernel/events";
import { skinForRoom, userSkinForRoom } from "@apps/xifang/play";
import { runRoomMemoryJob, runTrialMemoryJob, type MemoryJob, type TrialMemoryJob } from "@kernel/memoryJobs";
import { listMemoryDue, scheduleRoomMemory, scheduleTrialMemory } from "@kernel/memorySchedule";
import { db } from "@kernel/storage";
import { SEED_IDS } from "@kernel/seed";
import type { KuolieTrial, PlayRoom, Writer } from "@kernel/models";
import { loadLlmConfig } from "@apps/settings/config";
import { xifangData } from "@apps/xifang/data";

export function registerMemoryListeners(bus: EventBus) {
  const handle: Parameters<EventBus["subscribe"]>[1] = async event => {
    if (event.type !== "xifang.reply.saved" && event.type !== "xifang.room.viewed") return;
    const [room, config] = await Promise.all([
      xifangData.getRoom(event.payload.roomId), loadLlmConfig(),
    ]);
    if (!room) throw new Error("整理来源已不存在");
    const skin = await skinForRoom(room, event.payload.skinId);
    if (!skin) throw new Error("整理来源已不存在");
    try { await runRoomMemoryJob(room, skin, config); }
    finally { await scheduleRoomMemory(room.id).catch(() => {}); }
  };
  const offReply = bus.subscribe("xifang.reply.saved", handle, { retrySafe: true });
  const offView = bus.subscribe("xifang.room.viewed", handle, { retrySafe: true });
  if (typeof window === "undefined" || typeof document === "undefined") return () => { offReply(); offView(); };
  let running = false;
  let initialized = false;
  let stopped = false;

  async function tick() {
    if (running || stopped) return;
    running = true;
    try {
      if (!initialized) {
        // Discover old sources once. Subsequent ticks read only the due queue.
        const [rooms, trials] = await Promise.all([
          db.getAll<PlayRoom>("xifang_rooms"), db.getAll<KuolieTrial>("kuolie_trials"),
        ]);
        for (const room of rooms) {
          if (stopped) return;
          await scheduleRoomMemory(room.id);
        }
        for (const trial of trials) await scheduleTrialMemory(trial);
        initialized = true;
      }
      const due = (await listMemoryDue()).filter(row => row.dueAt <= Date.now())
        .sort((a, b) => a.dueAt - b.dueAt);
      let attempted = 0;
      for (const row of due) {
        if (stopped || attempted >= 3) break;
        const job = row.kind === "room"
          ? await db.get<MemoryJob>("kernel_meta", "memory_job_" + row.sourceId)
          : await db.get<TrialMemoryJob>("kernel_meta", "memory_trial_job_" + row.sourceId);
        // Failed jobs require manual retry after three attempts.
        if (job && (job.failures >= 3 || Date.parse(job.updatedAt) + 120000 * job.failures > Date.now())) continue;
        attempted++;
        try {
          if (row.kind === "room") {
            const room = await xifangData.getRoom(row.sourceId);
            if (!room) { await db.delete("kernel", "kernel_meta", row.id); continue; }
            const otherId = room.leftSkinId === userSkinForRoom(room) ? room.rightSkinId : room.leftSkinId;
            const skin = await skinForRoom(room, otherId);
            if (!skin) continue;
            try { await runRoomMemoryJob(room, skin, await loadLlmConfig(), { flush: room.status === "archived" }); }
            finally { await scheduleRoomMemory(room.id).catch(() => {}); }
          } else {
            const trial = await db.get<KuolieTrial>("kuolie_trials", row.sourceId);
            if (!trial) { await db.delete("kernel", "kernel_meta", row.id); continue; }
            const writerId = trial.writerA === SEED_IDS.humanWriter ? trial.writerB : trial.writerA;
            const writer = await db.get<Writer>("kernel_writers", writerId);
            if (!writer) continue;
            await runTrialMemoryJob(trial, writer, await loadLlmConfig(), {
              flush: trial.status !== "active" || Date.parse(trial.endsAt) <= Date.now(),
            });
          }
        } catch { /* Failure state is persisted by the job runner. */ }
      }
    } catch (error) { console.warn("[memory] 整理调度失败", error); }
    finally { running = false; }
  }
  const initial = window.setTimeout(() => void tick(), 15000);
  const interval = window.setInterval(() => void tick(), 60000);
  const onVisible = () => { if (document.visibilityState === "visible") void tick(); };
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    stopped = true;
    window.clearTimeout(initial);
    window.clearInterval(interval);
    document.removeEventListener("visibilitychange", onVisible);
    offReply(); offView();
  };
}