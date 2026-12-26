import { db } from "./storage";
import { consolidateRoom, consolidateTrial, flushRoomMemories } from "./memoryConsolidation";
import { scheduleTrialMemory } from "./memorySchedule";
import { ResourceBusyError } from "./resourceLock";
import { LlmError, type LlmConfig } from "./llm";
import type { KuolieTrial, PlayRoom, Skin, Writer } from "./models";

export type MemoryJob = {
  id: string;
  roomId: PlayRoom["id"];
  failures: number;
  updatedAt: string;
  reason: "config" | "network" | "other";
};

const LIMIT = 3;
const jobId = (roomId: string) => "memory_job_" + roomId;

/** Automatic attempts stop after repeated failures until the user retries. */
export async function runRoomMemoryJob(room: PlayRoom, skin: Skin, config: LlmConfig,
  options: { flush?: boolean; manual?: boolean } = {}) {
  const id = jobId(room.id);
  const previous = await db.get<MemoryJob>("kernel_meta", id);
  if (!options.manual && (previous?.failures ?? 0) >= LIMIT) {
    throw new Error("自动整理已暂停，请在记忆页重试。");
  }
  try {
    const result = options.flush
      ? await flushRoomMemories(room, skin, config)
      : await consolidateRoom(room, skin, config);
    if (previous && result) await db.atomic("kernel", [{ store: "kernel_meta", delete: id }], undefined,
      { store: "kernel_meta", id, value: previous }).catch(() => {});
    return result;
  } catch (error) {
    if (!(error instanceof ResourceBusyError)) {
      const job: MemoryJob = {
        id, roomId: room.id, failures: Math.min(LIMIT, (previous?.failures ?? 0) + 1),
        updatedAt: new Date().toISOString(),
        reason: error instanceof LlmError
          ? error.kind === "config" ? "config" : "network"
          : "other",
      };
      await db.atomic("kernel", [{ store: "kernel_meta", put: job }], undefined,
        { store: "kernel_meta", id, value: previous }).catch(() => {});
    }
    throw error;
  }
}

export type TrialMemoryJob = {
  id: string;
  trialId: KuolieTrial["id"];
  writerId: Writer["id"];
  failures: number;
  updatedAt: string;
  reason: MemoryJob["reason"];
};

/** Keep trial failures visible and stop automatic retries after repeated errors. */
export async function runTrialMemoryJob(trial: KuolieTrial, writer: Writer, config: LlmConfig,
  options: { manual?: boolean; flush?: boolean } = {}) {
  const id = "memory_trial_job_" + trial.id;
  const previous = await db.get<TrialMemoryJob>("kernel_meta", id);
  if (!options.manual && (previous?.failures ?? 0) >= LIMIT) return false;
  try {
    let changed = false;
    for (let i = 0; i < (options.flush ? 3 : 1); i++) {
      const result = await consolidateTrial(trial, writer, config, Boolean(options.flush || options.manual));
      if (!result) break;
      changed = true;
    }
    if (previous) await db.atomic("kernel", [{ store: "kernel_meta", delete: id }], undefined,
      { store: "kernel_meta", id, value: previous }).catch(() => {});
    await scheduleTrialMemory(trial).catch(() => {});
    return changed;
  } catch (error) {
    if (!(error instanceof ResourceBusyError)) {
      const job: TrialMemoryJob = {
        id, trialId: trial.id, writerId: writer.id,
        failures: Math.min(LIMIT, (previous?.failures ?? 0) + 1),
        updatedAt: new Date().toISOString(),
        reason: error instanceof LlmError ? error.kind === "config" ? "config" : "network" : "other",
      };
      await db.atomic("kernel", [{ store: "kernel_meta", put: job }], undefined,
        { store: "kernel_meta", id, value: previous }).catch(() => {});
    }
    await scheduleTrialMemory(trial).catch(() => {});
    throw error;
  }
}

export function listTrialMemoryJobs() {
  return db.prefixList<TrialMemoryJob>("kernel_meta", "memory_trial_job_");
}

export function listMemoryJobs() {
  return db.prefixList<MemoryJob>("kernel_meta", "memory_job_");
}
