import { SelectControl } from "../../ui/SelectControl";
import type { Skin, PlayRoom } from "@kernel/models";
import type { SkinId, RoomId } from "@kernel/ids";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Link } from "react-router-dom";
import { AppPane } from "@apps/_shared/AppPane";
import { combineStoreStatus, StoreGate, useStoreList } from "@apps/_shared/useStore";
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
import { entryPipes, parseWorldbookKeywords, pipesForBook, pipesForScope } from "@kernel/prompt";
import { FramePortal } from "../../ui/FramePortal";
import { Modal, type ModalSpec } from "../../ui/Modal";
import { worldbookData } from "./data";
import "./worldbook-interactions.css";

const PIPE_LABEL: Record<WorldbookPipe, string> = {
  play: "对戏戏文",
  trial: "扩列试聊",
  "kuolie-feed": "扩列更新",
  "yuexi-feed": "约戏更新",
};

const SCOPE_LABEL: Record<WorldbookBookScope, string> = {
  global: "全部场景",
  kuolie: "扩列",
  yuexi: "约戏",
};

const SCOPES: WorldbookBookScope[] = ["global", "kuolie", "yuexi"];
const BOOK_COLORS = ["var(--blue)", "var(--gl1)", "var(--deep)", "var(--tape-cyan)"];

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
  const [openBookId, setOpenBookId] = useState<string | null>(null);
  const [destination, setDestination] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confirmation, setConfirmation] = useState<ModalSpec | null>(null);

  function confirmDelete(title: string, summary: string, action: () => Promise<void>) {
    setConfirmation({
      icon: "file", title, summary, confirmLabel: "确认删除",
      onConfirm: action,
    });
  }

  const orderedBooks = useMemo(
    () => [...books.rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [books.rows],
  );
  const currentBook =
    orderedBooks.find((row) => row.id === openBookId) ?? orderedBooks[0] ?? null;

  useEffect(() => {
    if (!orderedBooks.length) {
      setOpenBookId(null);
      return;
    }
    if (!openBookId || !orderedBooks.some((row) => row.id === openBookId)) {
      setOpenBookId(orderedBooks[0].id);
    }
  }, [orderedBooks, openBookId]);

  const bookEntries = useMemo(
    () =>
      entries.rows
        .filter((row) => (currentBook ? row.bookId === currentBook.id : false))
        .sort((a, b) => a.title.localeCompare(b.title, "zh")),
    [entries.rows, currentBook],
  );

  const enabledCount = orderedBooks.filter((row) => row.enabled).length;
  const storeStatus = combineStoreStatus(books.status, entries.status);

  async function toggleEntry(entry: WorldbookEntry) {
    await worldbookData.put({ ...entry, enabled: !entry.enabled });
    entries.reload();
  }

  async function toggleBook(book: WorldbookBook) {
    await worldbookData.putBook({ ...book, enabled: !book.enabled });
    books.reload();
  }

  async function removeEntry(entry: WorldbookEntry) {
    await worldbookData.delete(entry.id);
    entries.reload();
  }

  return (
    <AppPane appId="worldbook">
      <Link className="kl-home" to="/" aria-label="返回主页">
        返回主页
      </Link>
      <div className="wb-grain" aria-hidden="true" />

      <StoreGate
        status={storeStatus}
        onRetry={() => {
          books.reload();
          entries.reload();
        }}
      >
        <header className="wb-hero">
          <p className="wb-ghost" aria-hidden="true">
            设定集
          </p>
          <h1 className="wb-headline">
            先开一本
            <br />
            世界书 <span className="wb-mark">WB</span> 再写规则
          </h1>
          <div className="wb-pair">
            <span className="wb-pill">{orderedBooks.length} 本在册</span>
            <span className="wb-pill blue">
              {currentBook ? `@${currentBook.title}` : `${enabledCount} 启用`}
            </span>
          </div>
          <div className="wb-callouts">
            <p>
              <span>↘</span>
              封面开关控制整本书
              <br />
              对戏、试聊、广场更新
            </p>
            <p>
              <span>↘</span>
              范围与触发
              <br />
              全部场景 / 扩列 / 约戏
            </p>
          </div>
        </header>

        <CoverRail
          books={orderedBooks}
          currentId={currentBook?.id ?? null}
          onSelect={setOpenBookId}
          onToggle={(book) => void toggleBook(book)}
          onEdit={(book) => setEditingBook(book)}
          dragging={dragging}
          onDropEntry={(entryId, bookId) => {
            setDragging(false);
            const entry = entries.rows.find(row => row.id === entryId);
            if (!entry || entry.bookId === bookId) return;
            setDestination(bookId);
            setEditing(entry);
          }}
        />

        <div className="wb-section">
          <h2>规则</h2>
          <span className="wb-section-note">点标题编辑 · 拖动把手移动</span>
        </div>

        <div className="wb-entries">
          {!currentBook ? (
            <p className="wb-empty">还没有世界书。先新开一本，再往里面写规则。</p>
          ) : bookEntries.length === 0 ? (
            <p className="wb-empty">这本书还没有规则</p>
          ) : (
            bookEntries.map((entry, i) => (
              <article key={entry.id} className={`wb-card wb-entry${entry.enabled ? "" : " is-off"}`}>
                <i className="wb-swatch" style={{ background: currentBook.color }} aria-hidden="true" />
                <div className="wb-main">
                  <div className="wb-entry-top">
                    <span
                      className="wb-drag-handle"
                      draggable
                      title="拖到上方世界书封面，确认后移动"
                      onDragStart={event => {
                        event.dataTransfer.setData("application/x-pastpoint-worldbook-entry", entry.id);
                        event.dataTransfer.effectAllowed = "move";
                        setDragging(true);
                      }}
                      onDragEnd={() => setDragging(false)}
                      aria-hidden="true"
                    >⠿</span>
                    <button type="button" className="wb-entry-open" onClick={() => setEditing(entry)}>
                      <span className="wb-order">{padIndex(i + 1)}</span>
                      <span className="wb-entry-name">{entry.title}</span>
                    </button>
                    <button
                      type="button"
                      className={entry.enabled ? "wb-toggle on" : "wb-toggle"}
                      aria-pressed={entry.enabled}
                      aria-label={entry.enabled ? "停用这条" : "启用这条"}
                      onClick={() => void toggleEntry(entry)}
                    >
                      <i /><span>{entry.enabled ? "启用" : "停用"}</span>
                    </button>
                    <button
                      type="button"
                      className="wb-rule-del"
                      aria-label={`删除 ${entry.title}`}
                      onClick={() => confirmDelete("删除这条规则？", `将删除「${entry.title}」，此操作无法撤销。`, () => removeEntry(entry))}
                    >
                      删
                    </button>
                  </div>
                  <div className="wb-rule-meta">
                    <span>{entry.trigger === "keyword" ? "关键词命中" : "始终注入"}</span>
                    {entry.trigger === "keyword" ? <span>{entry.keywords.join("、") || "尚未填写关键词"}</span> : null}
                    <span>{entryPipes({ ...entry, bookScope: currentBook.scope, bookTarget: currentBook.target }).map(pipe => PIPE_LABEL[pipe]).join(" · ")}</span>
                  </div>
                  <button type="button" className="wb-snippet" onClick={() => setEditing(entry)}>
                    {entry.content}
                  </button>
                </div>
              </article>
            ))
          )}
          {currentBook ? (
            <button type="button" className="wb-card wb-add-rule" onClick={() => setEditing("new")}>
              新增规则
            </button>
          ) : null}
        </div>

        <div className="wb-dock">
          <button type="button" className="wb-dock-btn" onClick={() => setEditingBook("new")}>
            新开世界书
          </button>
        </div>
      </StoreGate>

      {editing && (editing !== "new" || currentBook) ? (
        <EntryEditor
          initial={editing === "new" ? null : editing}
          onRequestDelete={entry => confirmDelete("删除这条规则？",
            `将删除「${entry.title}」，此操作无法撤销。`, async () => {
              await worldbookData.delete(entry.id);
              setEditing(null);
              setDestination(null);
              entries.reload();
            })}
          bookId={(editing === "new" ? currentBook!.id : editing.bookId) as WorldbookBookId}
          books={orderedBooks}
          initialDestination={destination}
          bookScope={asBookScope(
            (editing === "new"
              ? currentBook!.scope
              : books.rows.find((row) => row.id === editing.bookId)?.scope) ?? "global",
          )}
          onClose={() => { setEditing(null); setDestination(null); }}
          onSaved={(savedBookId) => {
            setEditing(null);
            setDestination(null);
            if (savedBookId) setOpenBookId(savedBookId);
            entries.reload();
          }}
        />
      ) : null}

      {editingBook ? (
        <BookEditor
          initial={editingBook === "new" ? null : editingBook}
          onRequestDelete={book => confirmDelete("删除这本世界书？",
            `「${book.title}」及其中所有规则都会删除，此操作无法撤销。`, async () => {
              await worldbookData.deleteBook(book.id);
              setEditingBook(null);
              books.reload();
              entries.reload();
            })}
          onClose={() => setEditingBook(null)}
          onSaved={(book) => {
            setEditingBook(null);
            books.reload();
            entries.reload();
            if (book) setOpenBookId(book.id);
          }}
        />
      ) : null}
      {confirmation ? <Modal spec={confirmation} onClose={() => setConfirmation(null)} /> : null}
    </AppPane>
  );
}

function CoverRail({
  books,
  currentId,
  onSelect,
  onToggle,
  onEdit,
  dragging,
  onDropEntry,
}: {
  books: WorldbookBook[];
  currentId: string | null;
  onSelect: (id: string) => void;
  onToggle: (book: WorldbookBook) => void;
  onEdit: (book: WorldbookBook) => void;
  dragging: boolean;
  onDropEntry: (entryId: string, bookId: string) => void;
}) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const hold = useRef<{ id: number; timer: number } | null>(null);
  const skipClick = useRef(false);
  const fromScroll = useRef(false);
  const frame = useRef(0);

  useEffect(() => {
    if (fromScroll.current) {
      fromScroll.current = false;
      return;
    }
    const rail = railRef.current;
    if (!rail || !currentId) return;
    const card = rail.querySelector<HTMLElement>(`[data-book-id="${CSS.escape(currentId)}"]`);
    if (!card) return;
    const left = card.offsetLeft - (rail.clientWidth - card.offsetWidth) / 2;
    rail.scrollTo({ left, behavior: "smooth" });
  }, [currentId, books.length]);

  function pickFromScroll() {
    const rail = railRef.current;
    if (!rail || !books.length) return;
    const mid = rail.scrollLeft + rail.clientWidth / 2;
    let best = books[0];
    let bestDist = Number.POSITIVE_INFINITY;
    for (const book of books) {
      const el = rail.querySelector<HTMLElement>(`[data-book-id="${CSS.escape(book.id)}"]`);
      if (!el) continue;
      const center = el.offsetLeft + el.offsetWidth / 2;
      const dist = Math.abs(center - mid);
      if (dist < bestDist) {
        bestDist = dist;
        best = book;
      }
    }
    if (best.id !== currentId) {
      fromScroll.current = true;
      onSelect(best.id);
    }
  }

  function clearHold() {
    if (!hold.current) return;
    window.clearTimeout(hold.current.timer);
    hold.current = null;
  }

  function onPointerDown(event: ReactPointerEvent<HTMLButtonElement>, book: WorldbookBook) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    clearHold();
    const pointerId = event.pointerId;
    hold.current = {
      id: pointerId,
      timer: window.setTimeout(() => {
        skipClick.current = true;
        hold.current = null;
        onEdit(book);
      }, 520),
    };
  }

  function onPointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    if (hold.current?.id === event.pointerId) clearHold();
  }

  if (books.length === 0) {
    return <div className="wb-fan is-empty" aria-label="世界书封面" />;
  }

  return (
    <div
      ref={railRef}
      className={books.length === 1 ? "wb-fan is-solo" : "wb-fan"}
      aria-label="世界书封面"
      onScroll={() => {
        if (frame.current) return;
        frame.current = window.requestAnimationFrame(() => {
          frame.current = 0;
          pickFromScroll();
        });
      }}
    >
      {books.map((book, i) => {
        const on = book.id === currentId;
        return (
          <article
            key={book.id}
            data-book-id={book.id}
            onDragOver={event => {
              if (dragging && book.id !== currentId) {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
              }
            }}
            onDrop={event => {
              const id = event.dataTransfer.getData("application/x-pastpoint-worldbook-entry");
              if (!id || !dragging) return;
              event.preventDefault();
              onDropEntry(id, book.id);
            }}
            className={`wb-fan-card${on ? " on" : ""}${dragging && !on ? " is-drop-target" : ""}`}
            style={{
              ["--wb-swatch" as string]: book.color,
              color: inkFor(book.color),
            }}
          >
            <button
              type="button"
              className={on ? "wb-cover-face on" : "wb-cover-face"}
              aria-current={on ? "true" : undefined}
              aria-label={`${book.title}，${SCOPE_LABEL[book.scope]}`}
              onPointerDown={(event) => onPointerDown(event, book)}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onClick={() => {
                if (skipClick.current) {
                  skipClick.current = false;
                  return;
                }
                onSelect(book.id);
              }}
            >
              <i className="wb-cover" aria-hidden="true" />
              <span className="wb-fan-code">WB · {padIndex(i + 1)}</span>
              <strong>{book.title}</strong>
              <span className="wb-fan-count">{SCOPE_LABEL[book.scope]}</span>
            </button>
            <button
              type="button"
              className={book.enabled ? "wb-toggle on" : "wb-toggle"}
              aria-pressed={book.enabled}
              aria-label={book.enabled ? `关掉 ${book.title}` : `挂载 ${book.title}`}
              onClick={() => onToggle(book)}
            >
              <i /><span>{book.enabled ? "已启用" : "已停用"}</span>
            </button>
            <button
              type="button"
              className="wb-cover-edit"
              aria-label={`改 ${book.title}`}
              onClick={() => onEdit(book)}
            >
              改
            </button>
          </article>
        );
      })}
    </div>
  );
}

function BookEditor({
  initial,
  onClose,
  onSaved,
  onRequestDelete,
}: {
  initial: WorldbookBook | null;
  onClose: () => void;
  onSaved: (book: WorldbookBook | null) => void;
  onRequestDelete: (book: WorldbookBook) => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const skins = useStoreList<Skin>("kernel_skins");
  const rooms = useStoreList<PlayRoom>("xifang_rooms");
  const [skinId, setSkinId] = useState<string>(initial?.target?.skinId ?? "");
  const [roomId, setRoomId] = useState<string>(initial?.target?.roomId ?? "");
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
      target: scope !== "kuolie" && (skinId || roomId) ? { skinId: skinId as SkinId || undefined, roomId: roomId as RoomId || undefined } : undefined,
      color,
      createdAt: initial?.createdAt ?? new Date().toISOString(),
    };
    await worldbookData.putBook(book);
    setBusy(false);
    onSaved(book);
  }

  function remove() {
    if (initial) onRequestDelete(initial);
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
            <p className="wb-label">生效场景</p>
            <p className="wb-help">全部场景包含对戏、扩列和约戏；下方还可限定皮设或窗口。</p>
            <div className="wb-picks">
              {SCOPES.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className={scope === kind ? "chip on" : "chip"}
                  onClick={() => { setScope(kind); if (kind === "kuolie") { setSkinId(""); setRoomId(""); } }}
                >
                  {SCOPE_LABEL[kind]}
                </button>
              ))}
            </div>
            {scope === "kuolie" ? <p className="wb-help">扩列是写作者皮下交流，不能绑定皮设或对戏窗口。</p> : null}
            {scope !== "kuolie" ? <>
            <p className="wb-help">绑定皮设或窗口后，仅在对戏戏文中生效。</p>
            <label className="wb-field wb-select-field">绑定皮设
              <SelectControl value={skinId} onChange={e => { setSkinId(e.target.value); setRoomId(""); }}>
                <option value="">不限</option>
                {skins.rows.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </SelectControl>
            </label>
            <label className="wb-field wb-select-field">绑定窗口
              <SelectControl value={roomId} onChange={e => setRoomId(e.target.value)}>
                <option value="">不限</option>
                {rooms.rows.filter(r => !skinId || r.leftSkinId === skinId || r.rightSkinId === skinId)
                  .map(r => <option key={r.id} value={r.id}>{r.relation || r.id}</option>)}
              </SelectControl>
            </label>
            </> : null}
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
  books,
  initialDestination,
  onClose,
  onSaved,
  onRequestDelete,
}: {
  initial: WorldbookEntry | null;
  bookId: WorldbookBookId;
  bookScope: WorldbookBookScope;
  books: WorldbookBook[];
  initialDestination: string | null;
  onClose: () => void;
  onSaved: (bookId?: string) => void;
  onRequestDelete: (entry: WorldbookEntry) => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [destinationId, setDestinationId] = useState(initialDestination ?? bookId);
  const destinationBook = books.find(book => book.id === destinationId);
  const moving = destinationId !== bookId;
  const [content, setContent] = useState(initial?.content ?? "");
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [trigger, setTrigger] = useState<WorldbookTrigger>(initial?.trigger ?? "always");
  const [keywords, setKeywords] = useState((initial?.keywords ?? []).join("、"));
  const [pipes, setPipes] = useState<WorldbookPipe[]>(
    initialDestination && destinationBook && destinationBook.scope !== bookScope
      ? pipesForScope({ kind: destinationBook.scope })
      : initial ? entryPipes({ ...initial, bookScope, bookTarget: destinationBook?.target }) : pipesForScope({ kind: bookScope }),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const effectiveScope = destinationBook?.scope ?? bookScope;
  const legacyScope = !moving && (initial?.scope.kind === "skin" || initial?.scope.kind === "room") ? initial.scope : null;
  const allowedPipes = legacyScope ? pipesForScope(legacyScope) : pipesForBook({ kind: effectiveScope }, destinationBook?.target);
  const validPipes = pipes.filter(pipe => allowedPipes.includes(pipe));

  function togglePipe(pipe: WorldbookPipe) {
    setPipes((cur) => (cur.includes(pipe) ? cur.filter((item) => item !== pipe) : [...cur, pipe]));
  }

  async function save() {
    if (!title.trim() || !content.trim() || validPipes.length === 0 ||
      (trigger === "keyword" && !parseWorldbookKeywords(keywords).length)) return;
    setBusy(true);
    const scope: WorldbookScope = !moving && (initial?.scope.kind === "skin" || initial?.scope.kind === "room")
      ? initial!.scope : { kind: destinationBook?.scope ?? bookScope };
    const entry: WorldbookEntry = {
      id: initial?.id ?? createId<WorldbookEntryId>("wbe"),
      bookId: destinationId as WorldbookBookId,
      title: title.trim(),
      content: content.trim(),
      enabled,
      scope,
      trigger,
      keywords: parseWorldbookKeywords(keywords),
      pipes: validPipes,
    };
    try {
      await worldbookData.put(entry);
      onSaved(destinationId);
    } catch {
      setError("保存失败，请检查本地存储后重试。");
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    if (initial) onRequestDelete(initial);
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
            {error ? <p role="alert">{error}</p> : null}
            {initial ? (
              <label className="wb-field">
                所属世界书
                <SelectControl value={destinationId} onChange={event => {
                  const id = event.target.value;
                  const book = books.find(row => row.id === id);
                  if (!book) return;
                  if (id === bookId && initial) setPipes(entryPipes({ ...initial, bookScope, bookTarget: book.target }));
                  else setPipes(pipesForBook({ kind: book.scope }, book.target));
                  setDestinationId(id as WorldbookBookId);
                }}>
                  {books.map(book => <option key={book.id} value={book.id}>{book.title}</option>)}
                </SelectControl>
                {moving ? <small>保存后移入目标书，生效范围随目标书调整。请确认下方生成场景。</small> : null}
              </label>
            ) : null}
            <label className="wb-field">
              词条标题
              <input value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <label className="wb-field">
              世界观设定
              <textarea value={content} rows={6} onChange={(event) => setContent(event.target.value)} />
            </label>
            <p className="wb-label">触发方式</p>
            <p className="wb-help">始终注入会在适用场景中携带规则；关键词命中仅在近期对话匹配时携带。</p>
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
              <label className="wb-field wb-keyword-field">
                关键词（任一命中）
                <small>用顿号、逗号或换行分隔；匹配最近六条对应对话，对戏仅匹配皮上消息。</small>
                <input value={keywords} placeholder="雾、灯、船" onChange={(event) => setKeywords(event.target.value)} />
              </label>
            ) : null}
            <p className="wb-label">进哪些生成</p>
            <div className="wb-picks">
              {allowedPipes.map((pipe) => (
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
              disabled={busy || !title.trim() || !content.trim() || validPipes.length === 0 ||
                (trigger === "keyword" && !parseWorldbookKeywords(keywords).length)}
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
