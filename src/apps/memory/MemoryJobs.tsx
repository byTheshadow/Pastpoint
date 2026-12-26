import { useEffect, useState } from "react";
import { listMemoryJobs, runRoomMemoryJob, listTrialMemoryJobs, runTrialMemoryJob, type MemoryJob, type TrialMemoryJob } from "@kernel/memoryJobs";
import { db } from "@kernel/storage";

import type { KuolieTrial, PlayRoom, Writer } from "@kernel/models";
import { loadLlmConfig } from "@apps/settings/config";
import { skinForRoom, userSkinForRoom } from "@apps/xifang/play";

const reasons = { config: "模型接口未配置", network: "模型请求失败", other: "整理未完成" };

export function MemoryJobs() {
  const [jobs, setJobs] = useState<MemoryJob[]>([]);
  const [trials, setTrials] = useState<TrialMemoryJob[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  async function refresh() {
    try {
      const [rooms, trialJobs] = await Promise.all([listMemoryJobs(), listTrialMemoryJobs()]);
      setJobs(rooms.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      setTrials(trialJobs);
    }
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
      const skin = await skinForRoom(room, otherId);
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
  async function retryTrial(job: TrialMemoryJob) {
    if (busy) return;
    setBusy(job.id);
    setMessage("");
    try {
      const [trial, writer] = await Promise.all([
        db.get<KuolieTrial>("kuolie_trials", job.trialId),
        db.get<Writer>("kernel_writers", job.writerId),
      ]);
      if (!trial || !writer) throw new Error("找不到试聊来源。");
      await runTrialMemoryJob(trial, writer, await loadLlmConfig(), { manual: true, flush: true });
      setMessage("试聊整理批次已完成。");
    } catch { setMessage("试聊整理失败，请检查模型配置和网络后重试。"); }
    finally { await refresh(); setBusy(null); }
  }
  return <section className="mem-jobs">
    <details>
      <summary>整理状态 · {jobs.length + trials.length} 项待处理</summary>
      <div className="mem-jobs-tools"><span>查看待处理的整理任务</span><button type="button" disabled={Boolean(busy)} onClick={() => void refresh()}>刷新状态</button></div>
      {jobs.map(job => <p key={job.id}>
        {job.roomId} · {reasons[job.reason]} · 失败 {job.failures} 次
        {job.failures >= 3 ? " · 自动整理已暂停" : ""}
        <button type="button" disabled={Boolean(busy)} onClick={() => void retry(job)}>
          {busy === job.id ? "整理中…" : "手动重试"}
        </button>
      </p>)}
      {trials.map(job => <p key={job.id}>
        试聊 {job.trialId} · {reasons[job.reason]} · 失败 {job.failures} 次
        {job.failures >= 3 ? " · 自动整理已暂停" : ""}
        <button type="button" disabled={Boolean(busy)} onClick={() => void retryTrial(job)}>
          {busy === job.id ? "整理中…" : "手动重试"}
        </button>
      </p>)}
      <span role="status">{message}</span>
    </details>
  </section>;
}
