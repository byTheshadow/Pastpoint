import { db } from "./storage";
import { withResourceLock } from "./resourceLock";

let checked = false;
/** Keep diagnostic metadata bounded. Never removes messages or memory notes. */
export async function pruneDiagnostics(now = Date.now()) {
  if (checked) return;
  checked = true;
  try {
    await withResourceLock("diagnostic_prune", async () => {
      const [calls, usage] = await Promise.all([
        db.prefixList<{ id: string; at: string }>("kernel_meta", "llm_call_"),
        db.prefixList<{ id: string; at: string }>("kernel_meta", "prompt_usage_"),
      ]);
      const cutoff = now - 30 * 86400000;
      const expired = [...calls, ...usage].sort((a,b) => b.at.localeCompare(a.at))
        .filter((row, i) => i >= 1000 || Date.parse(row.at) < cutoff);
      await db.atomic("kernel", expired.map(row => ({ store: "kernel_meta", delete: row.id })));
    });
  } catch { checked = false; }
}