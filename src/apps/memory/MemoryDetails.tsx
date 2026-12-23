import { useState } from "react";
import type { MemoryNote, Writer } from "@kernel/models";
import { currentRelationship } from "@kernel/memoryAccess";
import { memoryData } from "./data";

export function MemoryDetails({ note, onChange }: { note: MemoryNote; onChange: () => void }) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(note.content);
  const [error, setError] = useState("");
  const relation = currentRelationship(note);
  async function save() {
    if (!body.trim()) return;
    try {
      await memoryData.correct({ ...note, content: body.trim(), status: "active", relationship: note.relationship ? { ...note.relationship, description: body.trim() } : undefined });
      setEditing(false); onChange();
    } catch { setError("保存失败"); }
  }
  return <details>
    <summary>来源与管理</summary>
    {note.kind ? <p>类型：{note.kind}</p> : null}
    {note.source?.trialId ? <p>来源试聊：{note.source.trialId}</p> : null}
    {note.source?.lineIds?.length ? <p>来源消息：{note.source.lineIds.join("、")}</p> : null}
    {note.source?.roomId ? <p>来源窗口：{note.source.roomId}</p> : null}
    {note.source?.skinId ? <p>来源皮设：{note.source.skinId}</p> : null}
    {note.source?.partnerSkinId ? <p>另一方皮设：{note.source.partnerSkinId}</p> : null}
    {note.source?.from ? <p>时间：{note.source.from} 至 {note.source.to ?? "未知"}</p> : null}
    {note.source?.messageIds?.length ? <p>来源消息：{note.source.messageIds.join("、")}</p> : null}
    {relation ? <p>关系印象：{relation.description}</p> : null}
    {editing ? <><textarea value={body} onChange={e => setBody(e.target.value)} />
      <button type="button" onClick={() => void save()}>保存纠正</button>
      <button type="button" onClick={() => setEditing(false)}>取消</button></> :
      <button type="button" onClick={() => { setBody(note.content); setEditing(true); }}>纠正记忆</button>}
    <button type="button" onClick={() => {
      if (window.confirm("删除这条记忆？")) void memoryData.delete(note.id).then(onChange).catch(() => setError("删除失败"));
    }}>删除</button>
    <span role="status">{error}</span>
  </details>;
}

export function WriterMemories({ writers, notes, onChange }: {
  writers: Writer[]; notes: MemoryNote[]; onChange: () => void;
}) {
  const [writerId, setWriterId] = useState("");
  const selected = writers.find(w => w.id === writerId) ?? writers[0];
  const rows = notes.filter(n => n.scope === "writer" && n.ownerWriterId === selected?.id)
    .sort((a,b) => b.createdAt.localeCompare(a.createdAt));
  return <details className="mem-card">
    <summary>本我记忆与关系</summary>
    {selected ? <>
      <select aria-label="选择写作者" value={selected.id} onChange={e => setWriterId(e.target.value)}>
        {writers.map(w => <option key={w.id} value={w.id}>{w.cn}</option>)}
      </select>
      {rows.length ? rows.map(n => <article key={n.id} className="mem-card">
        <p>{n.content}</p><MemoryDetails note={n} onChange={onChange} />
      </article>) : <p>还没有本我记忆</p>}
    </> : <p>还没有写作者</p>}
  </details>;
}