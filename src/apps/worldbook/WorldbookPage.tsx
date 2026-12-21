import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AppPane } from "@apps/_shared/AppPane";
import { useStoreList } from "@apps/_shared/useStore";
import { createId } from "@kernel/ids";
import type { WorldbookBookId, WorldbookEntryId } from "@kernel/ids";
import type {
  WorldbookBook,
  WorldbookBookScope,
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

const SCOPE_LABEL: Record<WorldbookBookScope, string> = {
  global: "全局",
  kuolie: "扩列",
  yuexi: "约戏",
};

const PIPES: WorldbookPipe[] = ["play", "trial", "kuolie-feed", "yuexi-feed"];
const SCOPES: WorldbookBookScope[] = ["global", "kuolie", "yuexi"];
const BOOK_COLORS = ["var(--blue)", "var(--gl1)", "var(--deep)", "var(--tape-cyan)"];

type ViewMode = "pick" | "edit";
type FilterKey = "all" | "on" | "always" | "keyword";

function inkFor(color: string) {
  return color === "var(--gl1)" || color === "var(--tape-cyan)" ? "var(--ink)" : "#fff";
}

function padIndex(n: number) {
  return String(n).padStart(2, "0");
}

function asBookScope(kind: WorldbookScope["kind"] | WorldbookBookScope): WorldbookBookScope {
  return kind === "kuolie" || kind === "yuexi" ? kind : "global";
}

export function WorldbookPage() {
  const entries = useStoreList<WorldbookEntry>("worldbook_entries");
  const books = useStoreList<WorldbookBook>("worldbook_books");
  const [editing, setEditing] = useState<WorldbookEntry | "new" | null>(null);
  const [editingBook, setEditingBook] = useState<WorldbookBook | "new" | null>(null);
  const [view, setView] = useState<ViewMode>("pick");
  const [openBookId, setOpenBookId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");

  const orderedBooks = useMemo(
    () => [...books.rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [books.rows],
  );
  const openBook = orderedBooks.find((row) => row.id === openBookId) ?? null;
  const enabledBooks = orderedBooks.filter((row) => row.enabled);
  const fan = enabledBooks.slice(0, 4);
  const q = query.trim().toLowerCase();

  const bookEntries = useMemo(
    () =>
      entries.rows
        .filter((row) => (openBook ? row.bookId === openBook.id : true))
        .sort((a, b) => a.title.localeCompare(b.title, "zh")),
    [entries.rows, openBook],
  );

  const listed = useMemo(() => {
    return bookEntries.filter((row) => {
      if (filter === "on" && !row.enabled) return false;
      if (filter === "always" && row.trigger !== "always") return false;
      if (filter === "keyword" && row.trigger !== "keyword") return false;
      if (!q) return true;
      const hay = `${row.title}\n${row.content}\n${row.keywords.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [bookEntries, filter, q]);

  async function toggleEntry(entry: WorldbookEntry) {
    await worldbookData.put({ ...entry, enabled: !entry.enabled });
    entries.reload();
  }

  async function toggleBook(book: WorldbookBook) {
    await worldbookData.putBook({ ...book, enabled: !book.enabled });
    books.reload();
  }

  return (
    <AppPane appId="worldbook">
      <Link className="kl-home" to="/" aria-label="回河面">
        回河面
      </Link>
      <div className="wb-grain" aria-hidden="true" />
      <div className="wb-top">
        <div className="wb-switch" role="tablist" aria-label="设定集视图">
          <button
            type="button"
            role="tab"
            aria-selected={view === "pick"}
            className={view === "pick" ? "wb-tab on" : "wb-tab"}
            onClick={() => {
              setView("pick");
              setOpenBookId(null);
            }}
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
          {enabledBooks.length} 本启用 · {orderedBooks.length} 本在册
        </p>
      </div>

      {openBook && view === "pick" ? (
        <BookInterior
          book={openBook}
          rules={bookEntries}
          onBack={() => setOpenBookId(null)}
          onToggleBook={() => void toggleBook(openBook)}
          onToggleRule={(entry) => void toggleEntry(entry)}
          onEditRule={(entry) => setEditing(entry)}
          onAddRule={() => setEditing("new")}
          onEditBook={() => setEditingBook(openBook)}
        />
      ) : view === "pick" ? (
        <PickView
          books={orderedBooks}
          fan={fan}
          selectedId={openBookId}
          onOpen={(id) => setOpenBookId(id)}
          onToggle={(book) => void toggleBook(book)}
          onCreate={() => setEditingBook("new")}
        />
      ) : (
        <EditView
          books={orderedBooks}
          listed={listed}
          openBook={openBook}
          query={query}
          filter={filter}
          onQuery={setQuery}
          onFilter={setFilter}
          onOpenBook={setOpenBookId}
          onToggle={(entry) => void toggleEntry(entry)}
          onEdit={(entry) => setEditing(entry)}
          onCreateBook={() => setEditingBook("new")}
          onCreateRule={() => setEditing("new")}
        />
      )}

      {editing && (editing !== "new" || openBook) ? (
        <EntryEditor
          initial={editing === "new" ? null : editing}
          bookId={(editing === "new" ? openBook!.id : editing.bookId) as WorldbookBookId}
          bookScope={asBookScope(
            (editing === "new"
              ? openBook!.scope
              : books.rows.find((row) => row.id === editing.bookId)?.scope) ?? "global",
          )}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            entries.reload();
          }}
        />
      ) : null}

      {editingBook ? (
        <BookEditor
          initial={editingBook === "new" ? null : editingBook}
          onClose={() => setEditingBook(null)}
          onSaved={(book) => {
            setEditingBook(null);
            books.reload();
            entries.reload();
            setOpenBookId(book ? book.id : null);
            setView("pick");
          }}
        />
      ) : null}
    </AppPane>
  );
}

function PickView({
  books,
  fan,
  selectedId,
  onOpen,
  onToggle,
  onCreate,
}: {
  books: WorldbookBook[];
  fan: WorldbookBook[];
  selectedId: string | null;
  onOpen: (id: string) => void;
  onToggle: (book: WorldbookBook) => void;
  onCreate: () => void;
}) {
  return (
    <>
      <header className="wb-hero">
        <p className="wb-ghost" aria-hidden="true">
          设定集
        </p>
        <h1 className="wb-headline">
          先开一本
          <br />
          再往里写规则
          <span className="wb-mark" aria-hidden="true">
            WB
          </span>
        </h1>
        <p className="wb-lede">扇面是「本」世界书封面。打开一本书，再写规则、开或关。</p>
        <div className="wb-pair">
          <span className="wb-pill">{books.length} 本在册</span>
          <span className="wb-pill blue">{fan.length ? `${fan.length} 本亮着` : "尚未启用"}</span>
        </div>
      </header>

      <div className="wb-fan" aria-label="已启用的世界书">
        {fan.length === 0 ? (
          <button type="button" className="wb-fan-card is-empty" onClick={onCreate}>
            <span className="wb-fan-code">WB · 00</span>
            <strong>新开一本世界书</strong>
            <span className="wb-fan-count">扇面空着</span>
          </button>
        ) : (
          fan.map((book, i) => (
            <button
              key={book.id}
              type="button"
              className={`wb-fan-card${selectedId === book.id ? " is-on" : ""}`}
              style={{
                ["--wb-swatch" as string]: book.color,
                color: inkFor(book.color),
              }}
              onClick={() => onOpen(book.id)}
            >
              <i className="wb-cover" aria-hidden="true" />
              <span className="wb-fan-code">WB · {padIndex(i + 1)}</span>
              <strong>{book.title}</strong>
              <span className="wb-fan-count">{SCOPE_LABEL[book.scope]}</span>
            </button>
          ))
        )}
      </div>

      <div className="wb-section">
        <h2>在册的本</h2>
        <p>点封面打开；勾选决定整本是否挂载。</p>
      </div>

      <div className="wb-list">
        {books.length === 0 ? (
          <p className="wb-empty">还没有世界书。先新开一本，再往里面写规则。</p>
        ) : (
          books.map((book) => (
            <article key={book.id} className={`wb-card${book.enabled ? " on" : ""}`}>
              <span className="wb-swatch" style={{ background: book.color }} />
              <label className="wb-check">
                <input type="checkbox" checked={book.enabled} onChange={() => onToggle(book)} />
                <span />
                <span className="sr-only">启用 {book.title}</span>
              </label>
              <button type="button" className="wb-main" onClick={() => onOpen(book.id)}>
                <h3>{book.title}</h3>
                <p>{SCOPE_LABEL[book.scope]}</p>
              </button>
              <button type="button" className={book.enabled ? "wb-card-btn on" : "wb-card-btn"} onClick={() => onOpen(book.id)}>
                打开
              </button>
            </article>
          ))
        )}
      </div>

      <div className="wb-dock">
        <p>{books.length === 0 ? "从一本世界书开始" : "打开一本书再写规则"}</p>
        <button type="button" className="wb-dock-btn" onClick={onCreate}>
          新开世界书
        </button>
      </div>
    </>
  );
}

function BookInterior({
  book,
  rules,
  onBack,
  onToggleBook,
  onToggleRule,
  onEditRule,
  onAddRule,
  onEditBook,
}: {
  book: WorldbookBook;
  rules: WorldbookEntry[];
  onBack: () => void;
  onToggleBook: () => void;
  onToggleRule: (entry: WorldbookEntry) => void;
  onEditRule: (entry: WorldbookEntry) => void;
  onAddRule: () => void;
  onEditBook: () => void;
}) {
  return (
    <>
      <div className="wb-book-bar">
        <button type="button" className="wb-tab" onClick={onBack}>
          全部书
        </button>
        <h2>{book.title}</h2>
        <button
          type="button"
          className={book.enabled ? "wb-toggle on" : "wb-toggle"}
          aria-pressed={book.enabled}
          onClick={onToggleBook}
        >
          <i />
        </button>
      </div>
      <p className="wb-lede wb-pad">
        {SCOPE_LABEL[book.scope]} · {book.enabled ? "整本挂载中" : "整本已关掉"}
        {" · "}
        <button type="button" className="wb-text-btn" onClick={onEditBook}>
          改这本
        </button>
      </p>
      <div className="wb-entries">
        {rules.length === 0 ? (
          <p className="wb-empty">这本书还没有规则。</p>
        ) : (
          rules.map((entry, i) => (
            <article key={entry.id} className={`wb-entry${entry.enabled ? "" : " is-off"}`}>
              <div className="wb-entry-top">
                <button type="button" className="wb-entry-open" onClick={() => onEditRule(entry)}>
                  <span className="wb-order">{padIndex(i + 1)}</span>
                  <span className="wb-entry-name">{entry.title}</span>
                </button>
                <button
                  type="button"
                  className={entry.enabled ? "wb-toggle on" : "wb-toggle"}
                  aria-pressed={entry.enabled}
                  onClick={() => onToggleRule(entry)}
                >
                  <i />
                </button>
              </div>
              <button type="button" className="wb-snippet" onClick={() => onEditRule(entry)}>
                {entry.content}
              </button>
            </article>
          ))
        )}
      </div>
      <div className="wb-dock">
        <p>规则各自开关；书关掉则整本不进生成</p>
        <button type="button" className="wb-dock-btn" onClick={onAddRule}>
          新规则
        </button>
      </div>
    </>
  );
}

function EditView({
  books,
  listed,
  openBook,
  query,
  filter,
  onQuery,
  onFilter,
  onOpenBook,
  onToggle,
  onEdit,
  onCreateBook,
  onCreateRule,
}: {
  books: WorldbookBook[];
  listed: WorldbookEntry[];
  openBook: WorldbookBook | null;
  query: string;
  filter: FilterKey;
  onQuery: (value: string) => void;
  onFilter: (value: FilterKey) => void;
  onOpenBook: (id: string | null) => void;
  onToggle: (entry: WorldbookEntry) => void;
  onEdit: (entry: WorldbookEntry) => void;
  onCreateBook: () => void;
  onCreateRule: () => void;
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
        <h1>设定集词条</h1>
        <p>{openBook ? `正在看「${openBook.title}」` : "先选一本书，或从全部规则里改。"}</p>
      </div>
      <div className="wb-filters">
        <button type="button" className={!openBook ? "wb-chip on" : "wb-chip"} onClick={() => onOpenBook(null)}>
          全部规则
        </button>
        {books.map((book) => (
          <button
            key={book.id}
            type="button"
            className={openBook?.id === book.id ? "wb-chip on" : "wb-chip"}
            onClick={() => onOpenBook(book.id)}
          >
            {book.title}
          </button>
        ))}
      </div>
      <label className="wb-search">
        <span className="sr-only">搜索词条</span>
        <input value={query} placeholder="搜标题、正文或关键词" onChange={(event) => onQuery(event.target.value)} />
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
          <p className="wb-empty">{books.length === 0 ? "还没有世界书。" : "没有符合筛选的词条。"}</p>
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
                  onClick={() => onToggle(entry)}
                >
                  <i />
                </button>
              </div>
              <button type="button" className="wb-snippet" onClick={() => onEdit(entry)}>
                {entry.content}
              </button>
            </article>
          ))
        )}
      </div>
      <div className="wb-dock">
        <p>先有书，再有规则</p>
        {openBook ? (
          <button type="button" className="wb-dock-btn" onClick={onCreateRule}>
            新规则
          </button>
        ) : (
          <button type="button" className="wb-dock-btn" onClick={onCreateBook}>
            新开世界书
          </button>
        )}
      </div>
    </>
  );
}

function BookEditor({
  initial,
  onClose,
  onSaved,
}: {
  initial: WorldbookBook | null;
  onClose: () => void;
  onSaved: (book: WorldbookBook | null) => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [scope, setScope] = useState<WorldbookBookScope>(initial?.scope ?? "global");
  const [color, setColor] = useState(initial?.color ?? BOOK_COLORS[0]);
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!title.trim()) return;
    setBusy(true);
    const book: WorldbookBook = {
      id: initial?.id ?? createId<WorldbookBookId>("wbb"),
      title: title.trim(),
      enabled,
      scope,
      color,
      createdAt: initial?.createdAt ?? new Date().toISOString(),
    };
    await worldbookData.putBook(book);
    setBusy(false);
    onSaved(book);
  }

  async function remove() {
    if (!initial) return;
    setBusy(true);
    await worldbookData.deleteBook(initial.id);
    setBusy(false);
    onSaved(null);
  }

  return (
    <FramePortal>
      <div
        className="scrim wb-sheet-scrim"
        onClick={(event) => {
          if (event.target === event.currentTarget && !busy) onClose();
        }}
      >
        <div className="dlg wb-dlg" role="dialog" aria-modal="true" aria-labelledby="wb-book-title">
          <div className="dlg-body">
            <div className="wb-sheet-head">
              <h3 id="wb-book-title">{initial ? "改这本世界书" : "新开世界书"}</h3>
            </div>
            <label className="wb-field">
              书名
              <input value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <p className="wb-label">范围</p>
            <div className="wb-picks">
              {SCOPES.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className={scope === kind ? "chip on" : "chip"}
                  onClick={() => setScope(kind)}
                >
                  {SCOPE_LABEL[kind]}
                </button>
              ))}
            </div>
            <p className="wb-label">封面色</p>
            <div className="wb-picks">
              {BOOK_COLORS.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  className={color === swatch ? "wb-swatch-btn on" : "wb-swatch-btn"}
                  style={{ background: swatch }}
                  aria-label={swatch}
                  onClick={() => setColor(swatch)}
                />
              ))}
            </div>
            <label className="wb-inline">
              <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
              启用这本
            </label>
          </div>
          <div className="r">
            {initial ? (
              <button type="button" className="pill" disabled={busy} onClick={() => void remove()}>
                删除这本书
              </button>
            ) : (
              <button type="button" className="pill" disabled={busy} onClick={onClose}>
                取消
              </button>
            )}
            <button type="button" className="pill pri" disabled={busy || !title.trim()} onClick={() => void save()}>
              保存
            </button>
          </div>
        </div>
      </div>
    </FramePortal>
  );
}

function EntryEditor({
  initial,
  bookId,
  bookScope,
  onClose,
  onSaved,
}: {
  initial: WorldbookEntry | null;
  bookId: WorldbookBookId;
  bookScope: WorldbookBookScope;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [content, setContent] = useState(initial?.content ?? "");
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [trigger, setTrigger] = useState<WorldbookTrigger>(initial?.trigger ?? "always");
  const [keywords, setKeywords] = useState((initial?.keywords ?? []).join("、"));
  const [pipes, setPipes] = useState<WorldbookPipe[]>(
    initial ? entryPipes(initial) : pipesForScope({ kind: bookScope }),
  );
  const [busy, setBusy] = useState(false);

  function togglePipe(pipe: WorldbookPipe) {
    setPipes((cur) => (cur.includes(pipe) ? cur.filter((item) => item !== pipe) : [...cur, pipe]));
  }

  async function save() {
    if (!title.trim() || !content.trim() || pipes.length === 0) return;
    setBusy(true);
    const scope: WorldbookScope = { kind: bookScope };
    const entry: WorldbookEntry = {
      id: initial?.id ?? createId<WorldbookEntryId>("wbe"),
      bookId,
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
              <h3 id="wb-edit-title">{initial ? "编辑规则" : "新规则"}</h3>
            </div>
            <label className="wb-field">
              词条标题
              <input value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <label className="wb-field">
              世界观设定
              <textarea value={content} rows={6} onChange={(event) => setContent(event.target.value)} />
            </label>
            <p className="wb-label">怎么用</p>
            <div className="wb-picks">
              <button type="button" className={trigger === "always" ? "chip on" : "chip"} onClick={() => setTrigger("always")}>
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
                <input value={keywords} placeholder="雾、灯、船" onChange={(event) => setKeywords(event.target.value)} />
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
              启用这条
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
