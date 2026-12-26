import { db } from "./storage";
import { pendingRoomMessages } from "./memoryConsolidation";
import { loadMemorySettings } from "./memorySettings";
import type { KuolieTrial, PlayRoom } from "./models";

export type MemoryDue = {
  id: string;
  kind: "room" | "trial";
  sourceId: string;
  dueAt: number;
};
const dueId = (kind: MemoryDue["kind"], id: string) => "memory_due_" + kind + "_" + id;

async function setDue(kind: MemoryDue["kind"], sourceId: string, dueAt?: number) {
  const id = dueId(kind, sourceId);
  if (dueAt === undefined) {
    if (await db.get("kernel_meta", id)) await db.delete("kernel", "kernel_meta", id);
    return;
  }
  await db.put("kernel", "kernel_meta", { id, kind, sourceId, dueAt });
}

/** Persist the earliest due time so a reload can resume pending work. */
export async function scheduleRoomMemory(roomId: string) {
  const settings = await loadMemorySettings();
  if (!settings.enabled) return setDue("room", roomId);
  const { pending } = await pendingRoomMessages(roomId);
  const room = await db.get<PlayRoom>("xifang_rooms", roomId);
  if (pending.length && room?.status === "archived") return setDue("room", roomId, Date.now());
  if (pending.length >= settings.messageThreshold) return setDue("room", roomId, Date.now());
  if (pending.length < 4) return setDue("room", roomId);
  return setDue("room", roomId, Date.parse(pending[0].createdAt) + settings.hours * 3600000);
}

export async function scheduleTrialMemory(trial: KuolieTrial) {
  const settings = await loadMemorySettings();
  if (!settings.enabled) return setDue("trial", trial.id);
  const cursor = await db.get<{ count: number }>("kernel_meta", "trial_memory_cursor_" + trial.id);
  const pending = (trial.lines ?? []).slice(cursor?.count ?? 0);
  if (!pending.length) return setDue("trial", trial.id);
  if (trial.status !== "active" || Date.parse(trial.endsAt) <= Date.now() || pending.length >= settings.messageThreshold)
    return setDue("trial", trial.id, Date.now());
  if (pending.length >= 4) return setDue("trial", trial.id, Math.min(
    Date.parse(pending[0].createdAt) + settings.hours * 3600000, Date.parse(trial.endsAt)));
  // Check again when the trial ends, including short conversations.
  return setDue("trial", trial.id, Date.parse(trial.endsAt));
}

export function listMemoryDue() {
  return db.prefixList<MemoryDue>("kernel_meta", "memory_due_");
}