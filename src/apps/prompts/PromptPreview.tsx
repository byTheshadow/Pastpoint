import { useState } from "react";
import { lastPromptInspection, type PromptInspection } from "@kernel/promptAssembly";

export function PromptPreview() {
  const [snapshot, setSnapshot] = useState<PromptInspection | undefined>();
  const [status, setStatus] = useState("");
  function refresh() {
    const current = lastPromptInspection();
    setSnapshot(current);
    setStatus(current ? "" : "本次页面会话还没有组装过提示词。");
  }
  return <section className="paper-group">
    <h2>提示词预览</h2>
    <p>查看本标签页最近一次组装的内容。预览可能包含私人对话，仅保留在当前页面内存中。</p>
    <button type="button" onClick={refresh}>查看最近一次</button>
    {snapshot ? <>
      <p>场景 {snapshot.scene} · {snapshot.characters} 字符 · {snapshot.historyCount} 条历史消息</p>
      <p>世界书 {snapshot.worldIds.length} 条，超预算跳过 {snapshot.omittedWorldIds.length} 条，记忆 {snapshot.memoryIds.length} 条</p>
      <details><summary>查看来源编号</summary>
        <p>世界书 {snapshot.worldIds.join("、") || "无"}</p>
        <p>超预算 {snapshot.omittedWorldIds.join("、") || "无"}</p>
        <p>记忆 {snapshot.memoryIds.join("、") || "无"}</p>
      </details>
      <details><summary>查看完整提示词</summary>
        {snapshot.turns.map((turn, i) => <pre key={i} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
          {turn.role + "\n" + turn.content}
        </pre>)}
      </details>
      <button type="button" onClick={() => setSnapshot(undefined)}>收起预览</button>
    </> : null}
    <span role="status">{status}</span>
  </section>;
}
