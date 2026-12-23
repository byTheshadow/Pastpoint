import { db } from "./storage";

export async function recordPromptUsage(id: string, area: string, worldIds: string[], memoryIds: string[]) {
  try {
    await db.put("kernel", "kernel_meta", {
      id: "prompt_usage_" + id, area, at: new Date().toISOString(),
      worldIds, memoryIds,
    });
  } catch { /* Usage tracking should never prevent saving a reply. */ }
}