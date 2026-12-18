import { useMemo, useState } from "react";
import { AppPane } from "@apps/_shared/AppPane";
import { useStoreList } from "@apps/_shared/useStore";
import { createId } from "@kernel/ids";
import type { WorldbookEntryId } from "@kernel/ids";
import type {
  WorldbookEntry,
  WorldbookPipe,
  WorldbookScope,
  WorldbookTrigger,
} from "@kernel/models";
import { entryPipes, pipesForScope } from "@kernel/prompt";
import { FramePortal } from "../../ui/FramePortal";
import { worldbookData } from "./data";

const PIPE_LABEL: Record<WorldbookPipe, string> = {
  play: "对戏戏文",
  trial: "扩列试聊",
  "kuolie-feed": "扩列更新",
  "yuexi-feed": "约戏更新",
};

const SCOPE_LABEL: Record<WorldbookScope["kind"], string> = {
  global: "全局",
  kuolie: "扩列",
  yuexi: "约戏",
  skin: "某张皮",
  room: "某一场",
};

const PIPES: WorldbookPipe[] = ["play", "trial", "kuolie-feed", "yuexi-feed"];
type PickableScope = "global" | "kuolie" | "yuexi";
const SCOPES: PickableScope[] = ["global", "kuolie", "yuexi"];

function asPickableScope(kind: WorldbookScope["kind"]): PickableScope {
  return kind === "kuolie" || kind === "yuexi" ? kind : "global";
}

const SWATCHES = ["#0e1116", "#22c55e", "#0095ff", "#facc15", "#0e1a3d"];

type ViewMode = "pick" | "edit";
type FilterKey = "all" | "on" | "always" | "keyword";

function swatchFor(title: string) {
  let hash = 0;
  for (const ch of title) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return SWATCHES[hash % SWATCHES.length];
}

function swatchInk(swatch: string) {
  return swatch === "#22c55e" || swatch === "#facc15" ? "#0e1116" : "#fff";
}

function padIndex(n: number) {
  return String(n).padStart(2, "0");
}

export function WorldbookPage() {
  const entries = useStoreList<WorldbookEntry>("worldbook_entries");
  const [editing, setEditing] = useState<WorldbookEntry | "new" | null>(null);
  const [view, setView] = useState<ViewMode>("pick");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");

  const ordered = useMemo(
    () => [...entries.rows].sort((a, b) => a.title.localeCompare(b.title, "zh")),
    [entries.rows],
  );
  const enabled = ordered.filter((row) => row.enabled);
  const fan = enabled.slice(0, 4);
  const q = query.trim().toLowerCase();

  const listed = useMemo(() => {
    return ordered.filter((row) => {
      if (filter === "on" && !row.enabled) return false;
      if (filter === "always" && row.trigger !== "always") return false;
      if (filter === "keyword" && row.trigger !== "keyword") return false;
      if (!q) return true;
      const hay = `${row.title}\n${row.content}\n${row.keywords.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [ordered, filter, q]);

  async function toggle(entry: WorldbookEntry) {
    await worldbookData.put({ ...entry, enabled: !entry.enabled });
    entries.reload();
  }

  function openNew() {
    setEditing("new");
  }

  return (
    <AppPane appId="worldbook">
      <div className="wb-grain" aria-hidden="true" />
      <div className="wb-top">
        <div className="wb-switch" role="tablist" aria-label="设定集视图">
          <button
            type="button"
            role="tab"
            aria-selected={view === "pick"}
            className={view === "pick" ? "wb-tab on" : "wb-tab"}
            onClick={() => setView("pick")}
          >
            挑选
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "edit"}
            className={view === "edit" ? "wb-tab on" : "wb-tab"}
            onClick={() => setView("edit")}
          >
            编辑
          </button>
        </div>
        <p className="wb-meta">
          {enabled.length} 条启用 · {ordered.length} 条在册
        </p>
      </div>

      {view === "pick" ? (
        <PickView
          ordered={ordered}
          fan={fan}
          selectedId={selectedId}
          onSelect={(id) => setSelectedId(id)}
          onToggle={(entry) => void toggle(entry)}
          onEdit={(entry) => {
            setSelectedId(entry.id);
            setEditing(entry);
          }}
          onOpenEdit={() => setView("edit")}
          onCreate={openNew}
        />
      ) : (
        <EditView
          listed={listed}
          total={ordered.length}
          enabledCount={enabled.length}
          query={query}
          filter={filter}
          onQuery={setQuery}
          onFilter={setFilter}
          onToggle={(entry) => void toggle(entry)}
          onEdit={(entry) => {
            setSelectedId(entry.id);
            setEditing(entry);
          }}
          onCreate={openNew}
        />
      )}

      {editing ? (
        <EntryEditor
          initial={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            entries.reload();
          }}
        />
      ) : null}
    </AppPane>
  );
}

function PickView({
  ordered,
  fan,
  selectedId,
  onSelect,
  onToggle,
  onEdit,
  onOpenEdit,
  onCreate,
}: {
  ordered: WorldbookEntry[];
  fan: WorldbookEntry[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggle: (entry: WorldbookEntry) => void;
  onEdit: (entry: WorldbookEntry) => void;
  onOpenEdit: () => void;
  onCreate: () => void;
}) {
  return (
    <>
      <header className="wb-hero">
        <p className="wb-ghost" aria-hidden="true">
          设定集
        </p>
        <h1 className="wb-headline">
          勾选要带进
          <br />
          生成里的
          <span className="wb-mark" aria-hidden="true">
            WB
          </span>
          说明
        </h1>
        <p className="wb-lede">
          用在哪、怎么触发、进对戏还是广场更新。河面入口叫设定集；技术上仍是世界书。
        </p>
        <div className="wb-pair">
          <span className="wb-pill">{ordered.length} 在册</span>
          <span className="wb-pill blue">{fan.length ? `${fan.length} 本亮着` : "尚未启用"}</span>
        </div>
        <div className="wb-callouts">
          <p>
            <span>↘</span>
            勾选即挂载
            <br />
            对戏、试聊、广场更新
          </p>
          <p>
            <span>↘</span>
            范围与触发
            <br />
            全局 / 扩列 / 约戏
          </p>
        </div>
      </header>

      <div className="wb-fan" aria-label="已启用的设定">
        {fan.length === 0 ? (
          <button type="button" className="wb-fan-card is-empty" onClick={onCreate}>
            <span className="wb-fan-code">WB · 00</span>
            <strong>写一条全局规则</strong>
            <span className="wb-fan-count">扇面空着</span>
          </button>
        ) : (
          fan.map((entry, i) => {
            const pipes = entryPipes(entry);
            const swatch = swatchFor(entry.title);
            return (
              <button
                key={entry.id}
                type="button"
                className={`wb-fan-card${selectedId === entry.id ? " is-on" : ""}`}
                style={{
                  ["--wb-swatch" as string]: swatch,
                  color: swatchInk(swatch),
                }}
                onClick={() => onSelect(entry.id)}
              >
                <span className="wb-fan-code">WB · {padIndex(i + 1)}</span>
                <strong>{entry.title}</strong>
                <span className="wb-fan-count">{pipes.length} 路生成</span>
              </button>
            );
          })
        )}
      </div>

      <div className="wb-section">
        <h2>在册说明</h2>
        <p>勾选即挂载；点标题去改。</p>
      </div>

      <div className="wb-list">
        {ordered.length === 0 ? (
          <p className="wb-empty">还没有说明。先写一条全局规则，对戏、试聊、广场更新都会按它拼进模型。</p>
        ) : (
          ordered.map((entry) => (
            <BookCard
              key={entry.id}
              entry={entry}
              active={selectedId === entry.id}
              onSelect={() => onSelect(entry.id)}
              onToggle={() => onToggle(entry)}
              onEdit={() => onEdit(entry)}
            />
          ))
        )}
      </div>

      <div className="wb-dock">
        <p>
          {ordered.length === 0
            ? "从一条全局规则开始"
            : selectedId
              ? "点编辑改正文，勾选决定是否挂载"
              : "点封面或名册选一条"}
        </p>
        {ordered.length === 0 ? (
          <button type="button" className="wb-dock-btn" onClick={onCreate}>
            写一条
          </button>
        ) : (
          <button type="button" className="wb-dock-btn" onClick={onOpenEdit}>
            去编辑
          </button>
        )}
      </div>
    </>
  );
}

function BookCard({
  entry,
  active,
  onSelect,
  onToggle,
  onEdit,
}: {
  entry: WorldbookEntry;
  active: boolean;
  onSelect: () => void;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const pipes = entryPipes(entry);
  return (
    <article className={`wb-card${entry.enabled ? " on" : ""}${active ? " is-active" : ""}`}>
      <span className="wb-swatch" style={{ background: swatchFor(entry.title) }} />
      <label className="wb-check">
        <input type="checkbox" checked={entry.enabled} onChange={onToggle} />
        <span />
        <span className="sr-only">启用 {entry.title}</span>
      </label>
      <button
        type="button"
        className="wb-main"
        onClick={() => {
          onSelect();
          onEdit();
        }}
      >
        <h3>{entry.title}</h3>
        <p>
          {SCOPE_LABEL[entry.scope.kind]} · {entry.trigger === "always" ? "总是带上" : "关键词"}
          {entry.trigger === "keyword" && entry.keywords.length ? `（${entry.keywords.join("、")}）` : ""}
        </p>
        <div className="wb-pills">
          {pipes.map((pipe) => (
            <span key={pipe}>{PIPE_LABEL[pipe]}</span>
          ))}
        </div>
      </button>
      <button type="button" className={entry.enabled ? "wb-card-btn on" : "wb-card-btn"} onClick={onEdit}>
        编辑
      </button>
    </article>
  );
}

function EditView({
  listed,
  total,
  enabledCount,
  query,
  filter,
  onQuery,
  onFilter,
  onToggle,
  onEdit,
  onCreate,
}: {
  listed: WorldbookEntry[];
  total: number;
  enabledCount: number;
  query: string;
  filter: FilterKey;
  onQuery: (value: string) => void;
  onFilter: (value: FilterKey) => void;
  onToggle: (entry: WorldbookEntry) => void;
  onEdit: (entry: WorldbookEntry) => void;
  onCreate: () => void;
}) {
  const chips: { id: FilterKey; label: string }[] = [
    { id: "all", label: "全部" },
    { id: "on", label: "已启用" },
    { id: "always", label: "总是带上" },
    { id: "keyword", label: "关键词" },
  ];

  return (
    <>
      <div className="wb-editor-head">
        <span className="wb-editor-index" aria-hidden="true">
          ({padIndex(Math.max(total, 1))})
        </span>
        <h1>设定集词条</h1>
        <p>
          词条 {total}
          <span> · </span>
          启用 {enabledCount}
          <span> · </span>
          <em>雾面索引</em>
        </p>
      </div>

      <label className="wb-search">
        <span className="sr-only">搜索词条</span>
        <input
          value={query}
          placeholder="搜标题、正文或关键词"
          onChange={(event) => onQuery(event.target.value)}
        />
      </label>

      <div className="wb-filters">
        {chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            className={filter === chip.id ? "wb-chip on" : "wb-chip"}
            onClick={() => onFilter(chip.id)}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div className="wb-entries">
        {listed.length === 0 ? (
          <p className="wb-empty">
            {total === 0
              ? "还没有说明。先写一条全局规则。"
              : "没有符合筛选的词条。"}
          </p>
        ) : (
          listed.map((entry, i) => (
            <article key={entry.id} className={`wb-entry${entry.enabled ? "" : " is-off"}`}>
              <div className="wb-entry-top">
                <button type="button" className="wb-entry-open" onClick={() => onEdit(entry)}>
                  <span className="wb-order">{padIndex(i + 1)}</span>
                  <span className="wb-entry-name">{entry.title}</span>
                </button>
                <button
                  type="button"
                  className={entry.enabled ? "wb-toggle on" : "wb-toggle"}
                  aria-pressed={entry.enabled}
                  aria-label={entry.enabled ? `停用 ${entry.title}` : `启用 ${entry.title}`}
                  onClick={() => onToggle(entry)}
                >
                  <i />
                </button>
              </div>
              {entry.trigger === "keyword" && entry.keywords.length ? (
                <div className="wb-kws">
                  {entry.keywords.map((kw) => (
                    <span key={kw}>{kw}</span>
                  ))}
                </div>
              ) : (
                <p className="wb-always">总是带上 · {SCOPE_LABEL[entry.scope.kind]}</p>
              )}
              <button type="button" className="wb-snippet" onClick={() => onEdit(entry)}>
                {entry.content}
              </button>
            </article>
          ))
        )}
      </div>

      <div className="wb-dock">
        <p>词条改完会立刻进对应生成</p>
        <button type="button" className="wb-dock-btn" onClick={onCreate}>
          新的说明
        </button>
      </div>
    </>
  );
}

function EntryEditor({
  initial,
  onClose,
  onSaved,
}: {
  initial: WorldbookEntry | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [content, setContent] = useState(initial?.content ?? "");
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [scopeKind, setScopeKind] = useState<PickableScope>(
    asPickableScope(initial?.scope.kind ?? "global"),
  );
  const [trigger, setTrigger] = useState<WorldbookTrigger>(initial?.trigger ?? "always");
  const [keywords, setKeywords] = useState((initial?.keywords ?? []).join("、"));
  const [pipes, setPipes] = useState<WorldbookPipe[]>(
    initial ? entryPipes(initial) : pipesForScope({ kind: "global" }),
  );
  const [busy, setBusy] = useState(false);

  function togglePipe(pipe: WorldbookPipe) {
    setPipes((cur) => (cur.includes(pipe) ? cur.filter((item) => item !== pipe) : [...cur, pipe]));
  }

  async function save() {
    if (!title.trim() || !content.trim() || pipes.length === 0) return;
    setBusy(true);
    const scope: WorldbookScope = { kind: scopeKind };
    const entry: WorldbookEntry = {
      id: initial?.id ?? createId<WorldbookEntryId>("wbe"),
      title: title.trim(),
      content: content.trim(),
      enabled,
      scope,
      trigger,
      keywords: keywords
        .split(/[,，、\s]+/)
        .map((item) => item.trim())
        .filter(Boolean),
      pipes,
    };
    await worldbookData.put(entry);
    setBusy(false);
    onSaved();
  }

  async function remove() {
    if (!initial) return;
    await worldbookData.delete(initial.id);
    onSaved();
  }

  return (
    <FramePortal>
      <div
        className="scrim wb-sheet-scrim"
        onClick={(event) => {
          if (event.target === event.currentTarget && !busy) onClose();
        }}
      >
        <div className="dlg wb-dlg" role="dialog" aria-modal="true" aria-labelledby="wb-edit-title">
          <div className="dlg-body">
            <div className="wb-sheet-head">
              <h3 id="wb-edit-title">{initial ? "编辑说明" : "新的说明"}</h3>
              <span>{initial ? "改完立刻进生成" : "NEW"}</span>
            </div>
            <label className="wb-field">
              词条标题
              <input value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <label className="wb-field">
              世界观设定
              <textarea value={content} rows={6} onChange={(event) => setContent(event.target.value)} />
            </label>
            <p className="wb-label">用在哪里</p>
            <div className="wb-picks">
              {SCOPES.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className={scopeKind === kind ? "chip on" : "chip"}
                  onClick={() => {
                    setScopeKind(kind);
                    setPipes(pipesForScope({ kind }));
                  }}
                >
                  {SCOPE_LABEL[kind]}
                </button>
              ))}
            </div>
            <p className="wb-label">怎么用</p>
            <div className="wb-picks">
              <button
                type="button"
                className={trigger === "always" ? "chip on" : "chip"}
                onClick={() => setTrigger("always")}
              >
                总是带上
              </button>
              <button
                type="button"
                className={trigger === "keyword" ? "chip on" : "chip"}
                onClick={() => setTrigger("keyword")}
              >
                关键词命中
              </button>
            </div>
            {trigger === "keyword" ? (
              <label className="wb-field">
                关键词
                <input
                  value={keywords}
                  placeholder="雾、灯、船"
                  onChange={(event) => setKeywords(event.target.value)}
                />
              </label>
            ) : null}
            <p className="wb-label">进哪些生成</p>
            <div className="wb-picks">
              {PIPES.map((pipe) => (
                <button
                  key={pipe}
                  type="button"
                  className={pipes.includes(pipe) ? "chip on" : "chip"}
                  onClick={() => togglePipe(pipe)}
                >
                  {PIPE_LABEL[pipe]}
                </button>
              ))}
            </div>
            <label className="wb-inline">
              <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
              启用
            </label>
          </div>
          <div className="r">
            {initial ? (
              <button type="button" className="pill" disabled={busy} onClick={() => void remove()}>
                删除
              </button>
            ) : (
              <button type="button" className="pill" disabled={busy} onClick={onClose}>
                取消
              </button>
            )}
            <button
              type="button"
              className="pill pri"
              disabled={busy || !title.trim() || !content.trim() || pipes.length === 0}
              onClick={() => void save()}
            >
              保存
            </button>
          </div>
        </div>
      </div>
    </FramePortal>
  );
}

export default WorldbookPage;
