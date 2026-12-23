import { useEffect, useState } from "react";
import { listMemoryJobs, runRoomMemoryJob, type MemoryJob } from "@kernel/memoryJobs";
import { db } from "@kernel/storage";
import { identity } from "@kernel/identity";
import type { PlayRoom } from "@kernel/models";
import { loadLlmConfig } from "@apps/settings/config";
import { userSkinForRoom } from "@apps/xifang/play";

const reasons = { config: "模型接口未配置", network: "模型请求失败", other: "整理未完成" };

export function MemoryJobs() {
  const [jobs, setJobs] = useState<MemoryJob[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  async function refresh() {
    try { setJobs((await listMemoryJobs()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))); }
    catch { setMessage("无法读取整理状态。"); }
  }
  useEffect(() => { void refresh(); }, []);
  async function retry(job: MemoryJob) {
    if (busy) return;
    setBusy(job.id);
    setMessage("");
    try {
      const room = await db.get<PlayRoom>("xifang_rooms", job.roomId);
      if (!room) throw new Error("找不到这一场。");
      const otherId = room.leftSkinId === userSkinForRoom(room) ? room.rightSkinId : room.leftSkinId;
      const skin = await identity.getSkin(otherId);
      if (!skin) throw new Error("找不到对方皮设。");
      const done = await runRoomMemoryJob(room, skin, await loadLlmConfig(), { flush: true, manual: true });
      setMessage(done ? "整理完成。" : "本次批次已整理，仍有内容待处理。");
    } catch {
      setMessage("整理未完成，请检查模型配置和网络后重试。");
    } finally {
      await refresh();
      setBusy(null);
    }
  }
  return <section className="paper-group">
    <details>
      <summary>整理状态 · {jobs.length} 场待处理</summary>
      <button type="button" onClick={() => void refresh()}>刷新状态</button>
      {jobs.map(job => <p key={job.id}>
        {job.roomId} · {reasons[job.reason]} · 失败 {job.failures} 次
        {job.failures >= 3 ? " · 自动整理已暂停" : ""}
        <button type="button" disabled={Boolean(busy)} onClick={() => void retry(job)}>
          {busy === job.id ? "整理中…" : "手动重试"}
        </button>
      </p>)}
      <span role="status">{message}</span>
    </details>
  </section>;
}
