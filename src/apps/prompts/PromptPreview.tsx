import { useEffect, useRef, useState } from "react";
import { lastPromptInspection, type PromptInspection } from "@kernel/promptAssembly";
import { FramePortal } from "../../ui/FramePortal";
import { Sparkles } from "../../ui/icons";

export function PromptPreview() {
  const [snapshot, setSnapshot] = useState<PromptInspection | undefined>();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  function refresh() { setSnapshot(lastPromptInspection()); setStatus(""); }
  const scenes: Record<string, string> = { play: "对戏", trial: "皮下试聊", kuolie: "扩列", yuexi: "约戏", mirror: "皮设生成" };
  async function copy() {
    if (!snapshot) return;
    try {
      await navigator.clipboard.writeText(snapshot.turns.map(t => "[" + t.role + "]\n" + t.content).join("\n\n"));
      setStatus("已复制实际提示词");
    } catch { setStatus("复制失败，可选择下方文字复制。"); }
  }
  return <>
    <section className="prompt-preview-card" aria-labelledby="preview-title">
      <div className="prompt-preview-heading">
        <span className="prompt-preview-icon"><Sparkles size={21} /></span>
        <div><h2 id="preview-title">提示词预览</h2><p>查看最近一次请求实际使用的指导、世界书、记忆与上下文。</p></div>
      </div>
      <div className="prompt-preview-footer"><span>仅保留在当前标签页内存</span>
        <button type="button" className="prompt-secondary" onClick={() => { refresh(); setOpen(true); }}>查看最近一次</button></div>
    </section>
    <FramePortal>
      <dialog ref={dialog} className="prompt-dialog" aria-labelledby="prompt-dialog-title"
        onCancel={() => setOpen(false)} onClose={() => setOpen(false)}
        onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
        <div className="prompt-dialog-inner">
          <span className="prompt-drawer-handle" aria-hidden="true" />
          <header><div><span className="prompt-eyebrow">REQUEST SNAPSHOT</span><h2 id="prompt-dialog-title">实际组装预览</h2></div>
            <button className="prompt-secondary" type="button" autoFocus onClick={() => setOpen(false)}>关闭</button></header>
          <p className="prompt-privacy">可能包含私人对话，请留意周围环境及剪贴板内容。</p>
          <div className="prompt-dialog-actions">
            <button className="prompt-secondary" type="button" onClick={refresh}>刷新快照</button>
            <button className="prompt-secondary" type="button" disabled={!snapshot} onClick={() => void copy()}>复制提示词</button>
          </div>
          {snapshot ? <>
            <div className="prompt-metrics"><span>{scenes[snapshot.scene] ?? snapshot.scene}</span><span>{snapshot.characters} / {snapshot.budgetCharacters || "—"} 字符</span>
              <span>{snapshot.historyCount} 条历史</span><span>{snapshot.worldIds.length} 条世界书</span><span>{snapshot.memoryIds.length} 条记忆</span></div>
            <details className="prompt-sources"><summary>注入来源与预算</summary>
              <p>世界书 {snapshot.worldIds.join("、") || "无"}</p><p>记忆 {snapshot.memoryIds.join("、") || "无"}</p>
              <p>身份与指导等必选内容 {snapshot.requiredCharacters} 字符，完整保留。字符预算是本地安全上限，不等于模型 token 上限。</p>
              <p>世界书预算跳过 {snapshot.omittedWorldIds.length} 条 · {snapshot.omittedWorldIds.join("、") || "无"}</p>
              <p>记忆预算跳过 {snapshot.omittedMemoryIds.length} 条 · {snapshot.omittedMemoryIds.join("、") || "无"}</p>
              <p>历史窗口省略 {snapshot.omittedHistoryCount} 条，截短 {snapshot.trimmedHistoryCharacters} 字符</p></details>
            <div className="prompt-turns">{snapshot.turns.map((turn, i) =>
              <article key={i}><span>{turn.role.toUpperCase()} · {String(i + 1).padStart(2, "0")}</span><pre>{turn.content}</pre></article>)}</div>
          </> : <div className="prompt-preview-empty"><Sparkles size={30} /><h3>还没有请求快照</h3>
            <p>在本标签页发起一次对话请求，再来查看实际组装的内容。刷新页面后快照会清除。</p></div>}
          <span className="prompt-save-status" role="status">{status}</span>
        </div>
      </dialog>
    </FramePortal>
  </>;
}
