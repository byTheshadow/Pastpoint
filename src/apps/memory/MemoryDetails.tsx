import { useMemo, useState } from "react";
import type { MemoryNote, Writer } from "@kernel/models";
import { currentRelationship } from "@kernel/memoryAccess";
import { memoryData } from "./data";
import { Modal } from "../../ui/Modal";

const KIND_LABEL: Record<NonNullable<MemoryNote["kind"]>, string> = {
  event: "事件",
  "plot-point": "重要节点",
  prop: "重要道具",
  emotion: "情绪",
  preference: "偏好",
  boundary: "边界",
  reflection: "反思",
  relationship: "关系",
};

function formatWhen(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function SourceRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="mem-src-row">
      <span className="mem-src-k">{label}</span>
      <span className="mem-src-v">{value}</span>
    </div>
  );
}

export function MemoryDetails({
  note,
  onChange,
  allowDelete = false,
}: {
  note: MemoryNote;
  onChange: () => void;
  allowDelete?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(note.content);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const relation = currentRelationship(note);
  const internals: { label: string; value: string }[] = [];
  if (note.source?.trialId) internals.push({ label: "试聊编号", value: note.source.trialId });
  if (note.source?.lineIds?.length) internals.push({ label: "来源消息", value: note.source.lineIds.join("、") });
  if (note.source?.roomId) internals.push({ label: "窗口编号", value: note.source.roomId });
  if (note.source?.skinId) internals.push({ label: "皮设编号", value: note.source.skinId });
  if (note.source?.partnerSkinId) internals.push({ label: "另一方编号", value: note.source.partnerSkinId });
  if (note.source?.messageIds?.length) internals.push({ label: "消息编号", value: note.source.messageIds.join("、") });
  if (note.source?.memoryIds?.length) internals.push({ label: "记忆编号", value: note.source.memoryIds.join("、") });

  async function save() {
    if (!body.trim()) return;
    try {
      await memoryData.correct({
        ...note,
        content: body.trim(),
        status: "active",
        relationship: note.relationship ? { ...note.relationship, description: body.trim() } : undefined,
      });
      setEditing(false);
      onChange();
    } catch {
      setError("保存失败");
    }
  }

  return (
    <div className={`mem-manage${open ? " is-open" : ""}`}>
      <button type="button" className="mem-manage-toggle" onClick={() => setOpen((v) => !v)}>
        <span>来源与管理</span>
        <span className="mem-manage-chev">{open ? "收起" : "展开"}</span>
      </button>
      {open ? (
        <div className="mem-manage-body">
          <div className="mem-src-block">
            {note.kind ? <SourceRow label="类型" value={KIND_LABEL[note.kind] ?? note.kind} /> : null}
            {note.source?.from ? (
              <SourceRow label="时间" value={`${note.source.from} 至 ${note.source.to ?? "未知"}`} />
            ) : null}
            {relation ? <SourceRow label="关系印象" value={relation.description} /> : null}
            {!note.kind && !note.source?.from && !relation ? (
              <p className="mem-src-empty">这条记忆没有额外来源说明。</p>
            ) : null}
          </div>
          {internals.length ? (
            <details className="mem-src-ids">
              <summary>内部编号</summary>
              {internals.map((row) => (
                <SourceRow key={row.label} label={row.label} value={row.value} />
              ))}
            </details>
          ) : null}
          {editing ? (
            <div className="mem-correct">
              <textarea
                className="mem-textarea"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                aria-label="纠正记忆"
              />
              <div className="mem-correct-actions">
                <button type="button" className="mem-chip" onClick={() => setEditing(false)}>
                  取消
                </button>
                <button type="button" className="mem-chip is-on" onClick={() => void save()}>
                  保存纠正
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="mem-chip"
              onClick={() => {
                setBody(note.content);
                setEditing(true);
              }}
            >
              纠正记忆
            </button>
          )}
          {allowDelete ? (
            <button
              type="button"
              className="mem-chip mem-chip-danger"
              onClick={() => {
                setConfirmDelete(true);
              }}
            >
              删除
            </button>
          ) : null}
          {confirmDelete ? <Modal onClose={() => setConfirmDelete(false)} spec={{
            icon: "lock", title: "删除这条记忆", summary: "删除后无法恢复，依赖这条记忆的整理结果会失效。",
            confirmLabel: "确认删除", onConfirm: async () => { await memoryData.delete(note.id); onChange(); },
          }} /> : null}
          {error ? (
            <span className="mem-manage-err" role="status">
              {error}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function WriterMemories({
  writers,
  notes,
  onChange,
}: {
  writers: Writer[];
  notes: MemoryNote[];
  onChange: () => void;
}) {
  const [writerId, setWriterId] = useState("");
  const [open, setOpen] = useState(true);
  const writerNotes = useMemo(() => notes.filter((n) => n.scope === "writer"), [notes]);
  const selected = writers.find((w) => w.id === writerId) ?? writers[0];
  const rows = writerNotes
    .filter((n) => n.ownerWriterId === selected?.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  if (!writers.length) {
    return (
      <section className="mem-self">
        <div className="mem-self-head">
          <div className="mem-self-title-wrap">
            <span className="mem-self-dot" aria-hidden="true" />
            <h3 className="mem-self-title">本我记忆与关系</h3>
          </div>
        </div>
        <p className="mem-self-empty">还没有本我写作者。去扩列或约戏遇见之后，这里会记下他们的本我。</p>
      </section>
    );
  }

  return (
    <section className={`mem-self${open ? "" : " is-collapsed"}`}>
      <div className="mem-self-head">
        <button type="button" className="mem-self-toggle" onClick={() => setOpen((v) => !v)}>
          <span className="mem-self-title-wrap">
            <span className="mem-self-dot" aria-hidden="true" />
            <h3 className="mem-self-title">本我记忆与关系</h3>
            <span className="mem-self-badge">共 {writerNotes.length} 条</span>
          </span>
          <span className="mem-self-chev">{open ? "收起" : "展开"}</span>
        </button>
      </div>
      {open ? (
        <div className="mem-self-body">
          <div className="mem-self-filters" role="tablist" aria-label="本我写作者筛选">
            {writers.map((writer) => {
              const count = writerNotes.filter((n) => n.ownerWriterId === writer.id).length;
              const on = writer.id === selected.id;
              return (
                <button
                  key={writer.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  className={`mem-self-pill${on ? " is-on" : ""}`}
                  onClick={() => setWriterId(writer.id)}
                >
                  <span className="mem-self-pill-name">{writer.cn}</span>
                  <span className="mem-self-pill-n">{count}</span>
                </button>
              );
            })}
          </div>
          {rows.length ? (
            <div className="mem-self-track">
              {(["memory", "relationship"] as const).map(group => {
                const items = rows.filter(note => (note.kind === "relationship") === (group === "relationship"));
                if (!items.length) return null;
                return <div key={group} className="mem-self-group">
                  <h4>{group === "relationship" ? "关系印象" : "本我记忆"} · {items.length} 条</h4>
                  {items.map((note) => (
                <article key={note.id} className="mem-self-card">
                  <div className="mem-self-card-meta">
                    <span className="mem-self-tag">{note.tag}</span>
                    <span className="mem-self-time">{formatWhen(note.createdAt)}</span>
                  </div>
                  <p className="mem-self-text">{note.content}</p>
                  <MemoryDetails note={note} onChange={onChange} allowDelete />
                </article>
                  ))}
                </div>;
              })}
            </div>
          ) : (
            <p className="mem-self-empty">
              {selected.cn} 还没有本我记忆。对戏沉淀之后，这里会留下他们自己的痕迹。
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
