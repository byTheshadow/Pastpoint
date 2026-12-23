import { db } from "./storage";
import { consolidateRoom, flushRoomMemories } from "./memoryConsolidation";
import { ResourceBusyError } from "./resourceLock";
import { LlmError, type LlmConfig } from "./llm";
import type { PlayRoom, Skin } from "./models";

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

export function listMemoryJobs() {
  return db.prefixList<MemoryJob>("kernel_meta", "memory_job_");
}
