import { MemoryDetails, WriterMemories } from "./MemoryDetails";
import { MemoryJobs } from "./MemoryJobs";
import type { Writer } from "@kernel/models";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AppPane } from "@apps/_shared/AppPane";
import { combineStoreStatus, StoreGate, useStoreList } from "@apps/_shared/useStore";
import { createId } from "@kernel/ids";
import type { MemoryNoteId, RoomId, SkinId } from "@kernel/ids";
import type { MemoryNote, MemoryNoteTag, PlayRoom, Skin } from "@kernel/models";
import { SEED_IDS } from "@kernel/seed";
import { composeMirror, skinBackground, skinExtra } from "@kernel/skin";
import { Face } from "../../ui/Face";
import { FramePortal } from "../../ui/FramePortal";
import { Plus, Search, X } from "../../ui/icons";
import { memoryData } from "./data";
import "./memory.css";
import "./memory-polish.css";
import { Modal } from "../../ui/Modal";

const TAGS: MemoryNoteTag[] = ["关键剧情", "性格偏好", "重要约定", "细节习惯", "明确边界", "重要节点", "重要道具"];
const ALL_ROOMS = "__all__";
const CUSTOM_ROOM = "__custom__";

function clip(text: string, n: number) {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  return `${t.slice(0, n)}…`;
}

function padIndex(n: number) {
  return String(n).padStart(2, "0");
}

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

function stageLabel(stage: PlayRoom["stage"]) {
  return stage === "try" ? "试戏" : "正式场";
}

function roomsForSkin(rooms: PlayRoom[], skinId: SkinId) {
  return rooms
    .filter((room) => room.leftSkinId === skinId || room.rightSkinId === skinId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function roomLabel(room: PlayRoom, skins: Skin[]) {
  const other =
    room.leftSkinId === SEED_IDS.humanSkin
      ? skins.find((s) => s.id === room.rightSkinId)
      : room.rightSkinId === SEED_IDS.humanSkin
        ? skins.find((s) => s.id === room.leftSkinId)
        : skins.find((s) => s.id === room.rightSkinId) ?? skins.find((s) => s.id === room.leftSkinId);
  const who = other?.name.trim() || "这一场";
  const rel = room.relation.trim();
  return rel ? `${who} · ${stageLabel(room.stage)} · ${rel}` : `${who} · ${stageLabel(room.stage)}`;
}

function noteWindowLabel(note: MemoryNote, rooms: PlayRoom[], skins: Skin[]) {
  if (note.roomId) {
    const room = rooms.find((row) => row.id === note.roomId);
    return room ? roomLabel(room, skins) : "这一场已不在";
  }
  return note.windowLabel?.trim() || "未标明这一场";
}

function quoteFor(skin: Skin) {
  const mirror = skin.mirror?.trim();
  if (mirror) return clip(mirror, 72);
  const bg = skinBackground(skin);
  if (bg) return clip(bg, 72);
  const extra = skinExtra(skin);
  if (extra) return clip(extra, 72);
  const packed = composeMirror(skin);
  if (packed) return clip(packed, 72);
  return "还没有镜中我";
}

function subtitleFor(skin: Skin, rooms: PlayRoom[]) {
  const mine = roomsForSkin(rooms, skin.id);
  if (!mine.length) return "还没有这一场";
  const formal = mine.filter((r) => r.stage === "formal").length;
  const trial = mine.filter((r) => r.stage === "try").length;
  const bits: string[] = [];
  if (formal) bits.push(`${formal} 场正式场`);
  if (trial) bits.push(`${trial} 场试戏`);
  const rel = mine[0]?.relation.trim();
  if (rel) bits.push(rel);
  return bits.join(" · ");
}

export function MemoryPage() {
  const skins = useStoreList<Skin>("kernel_skins");
  const rooms = useStoreList<PlayRoom>("xifang_rooms");
  const notes = useStoreList<MemoryNote>("memory_notes");
  const writers = useStoreList<Writer>("kernel_writers");
  const roomNotes = useMemo(() => notes.rows.filter(n => n.scope !== "writer"), [notes.rows]);
  const storeStatus = combineStoreStatus(skins.status, rooms.status, notes.status, writers.status);

  const others = useMemo(
    () =>
      skins.rows
        .filter((skin) => skin.id !== SEED_IDS.humanSkin && skin.writerId !== SEED_IDS.humanWriter)
        .sort((a, b) => a.name.localeCompare(b.name, "zh")),
    [skins.rows],
  );

  const [skinId, setSkinId] = useState<string | null>(null);
  const [roomFilter, setRoomFilter] = useState<string>(ALL_ROOMS);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [swap, setSwap] = useState(false);
  const [sheetRoom, setSheetRoom] = useState<string>(CUSTOM_ROOM);
  const [customLabel, setCustomLabel] = useState("");
  const [sheetTag, setSheetTag] = useState<MemoryNoteTag>("关键剧情");
  const [sheetBody, setSheetBody] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MemoryNote | null>(null);

  useEffect(() => {
    if (!hint) return;
    const t = window.setTimeout(() => setHint(null), 2400);
    return () => window.clearTimeout(t);
  }, [hint]);

  useEffect(() => {
    if (!others.length) {
      setSkinId(null);
      return;
    }
    if (!skinId || !others.some((s) => s.id === skinId)) {
      setSkinId(others[0].id);
    }
  }, [others, skinId]);

  const active = others.find((s) => s.id === skinId) ?? null;
  const skinRooms = active ? roomsForSkin(rooms.rows, active.id) : [];

  useEffect(() => {
    if (roomFilter === ALL_ROOMS) return;
    const existsRoom = skinRooms.some((r) => r.id === roomFilter);
    const existsCustom = roomNotes.some(
      (n) => n.skinId === active?.id && !n.roomId && (n.windowLabel || "未标明这一场") === roomFilter,
    );
    if (!existsRoom && !existsCustom) setRoomFilter(ALL_ROOMS);
  }, [skinRooms, roomNotes, roomFilter, active?.id]);

  const customPills = useMemo(() => {
    if (!active) return [] as { key: string; label: string; count: number }[];
    const map = new Map<string, number>();
    for (const note of roomNotes) {
      if (note.skinId !== active.id || note.roomId) continue;
      const label = note.windowLabel?.trim() || "未标明这一场";
      map.set(label, (map.get(label) ?? 0) + 1);
    }
    return [...map.entries()].map(([label, count]) => ({ key: label, label, count }));
  }, [roomNotes, active]);

  const filtered = useMemo(() => {
    if (!active) return [] as MemoryNote[];
    const q = query.trim().toLowerCase();
    return roomNotes
      .filter((note) => note.skinId === active.id)
      .filter((note) => {
        if (roomFilter === ALL_ROOMS) return true;
        if (note.roomId) return note.roomId === roomFilter;
        return (note.windowLabel?.trim() || "未标明这一场") === roomFilter;
      })
      .filter((note) => {
        if (!q) return true;
        const win = noteWindowLabel(note, rooms.rows, skins.rows).toLowerCase();
        return (
          note.content.toLowerCase().includes(q) ||
          note.tag.toLowerCase().includes(q) ||
          win.includes(q)
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [active, roomNotes, roomFilter, query, rooms.rows, skins.rows]);

  const totalForSkin = active ? roomNotes.filter((n) => n.skinId === active.id).length : 0;

  function selectSkin(id: string) {
    if (id === skinId) return;
    setSkinId(id);
    setRoomFilter(ALL_ROOMS);
    setSwap(true);
    window.setTimeout(() => setSwap(false), 420);
  }

  function step(delta: number) {
    if (!others.length || !skinId) return;
    const idx = others.findIndex((s) => s.id === skinId);
    const next = others[(idx + delta + others.length) % others.length];
    selectSkin(next.id);
  }

  function openSheet() {
    if (!active) return;
    const preset =
      roomFilter !== ALL_ROOMS && skinRooms.some((r) => r.id === roomFilter)
        ? roomFilter
        : skinRooms[0]?.id ?? CUSTOM_ROOM;
    setSheetRoom(preset);
    setCustomLabel(roomFilter !== ALL_ROOMS && !skinRooms.some((r) => r.id === roomFilter) ? roomFilter : "");
    setSheetTag("关键剧情");
    setSheetBody("");
    setSheetOpen(true);
  }

  async function saveNote() {
    if (!active || busy) return;
    const content = sheetBody.trim();
    if (!content) {
      setHint("请先写下这一条记忆");
      return;
    }
    let roomId: RoomId | null = null;
    let windowLabel: string | undefined;
    if (sheetRoom === CUSTOM_ROOM) {
      const label = customLabel.trim();
      if (!label) {
        setHint("请写一个窗口名，或选一场现有对戏");
        return;
      }
      windowLabel = label;
    } else {
      roomId = sheetRoom as RoomId;
    }
    setBusy(true);
    try {
      const note: MemoryNote = {
        id: createId<MemoryNoteId>("mem"),
        skinId: active.id,
        ownerWriterId: active.writerId, scope: "room",
        roomId,
        tag: sheetTag,
        kind: sheetTag === "明确边界" ? "boundary" : sheetTag === "性格偏好" ? "preference" : "event",
        content,
        pinned: false,
        createdAt: new Date().toISOString(),
        windowLabel,
      };
      await memoryData.put(note);
      notes.reload();
      setSheetOpen(false);
      if (roomId) setRoomFilter(roomId);
      else if (windowLabel) setRoomFilter(windowLabel);
    } finally {
      setBusy(false);
    }
  }

  async function togglePin(note: MemoryNote) {
    await memoryData.put({ ...note, pinned: !note.pinned });
    notes.reload();
  }

  async function removeNote(note: MemoryNote) {
    await memoryData.delete(note.id);
    notes.reload();
  }

  const dockStatus = active
    ? `${active.name} · ${roomFilter === ALL_ROOMS ? "全部场" : skinRooms.find((r) => r.id === roomFilter) ? roomLabel(skinRooms.find((r) => r.id === roomFilter)!, skins.rows) : roomFilter}`
    : "还没有可以记的皮";

  return (
    <AppPane appId="memory">
      <Link className="kl-home" to="/" aria-label="返回主页">
        返回主页
      </Link>
      <div className="mem-ambient" aria-hidden="true">
        <i className="mem-orb mem-orb-1" />
        <i className="mem-orb mem-orb-2" />
        <i className="mem-orb mem-orb-3" />
      </div>

      <StoreGate
        status={storeStatus}
        onRetry={() => {
          skins.reload();
          rooms.reload();
          notes.reload();
          writers.reload();
        }}
      >
        <div className="mem-shell">
          <header className="mem-header">
            <div className="mem-brand">
              <div className="mem-eyebrow">
                <span className="mem-eyebrow-pill">ARCHIVE</span>
                <span>按皮记下这一场</span>
              </div>
              <h1 className="mem-title">MEMORY</h1>
            </div>
            <div className="mem-circles">
              <button
                type="button"
                className={`mem-circle${searchOpen ? " is-on" : ""}`}
                aria-label="搜索"
                onClick={() => {
                  setSearchOpen((open) => {
                    if (open) setQuery("");
                    return !open;
                  });
                }}
              >
                <Search size={15} />
              </button>
              <button
                type="button"
                className="mem-circle"
                aria-label="新增"
                disabled={!active}
                onClick={openSheet}
              >
                <Plus size={15} />
              </button>
            </div>
            <MemoryJobs />
          </header>

          <div className={`mem-search${searchOpen ? " is-open" : ""}`}>
            <div className="mem-search-inner">
              <div className="mem-search-pill">
                <Search size={14} />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索当前这张皮的记忆…"
                />
              </div>
            </div>
          </div>

          {others.length === 0 ? (
            <div className="mem-empty-dock">
              <strong>还没有可以记的皮</strong>
              <span>去扩列或约戏遇见第一张皮，再回来写下记忆。</span>
              <div className="mem-empty-links">
                <Link to="/kuolie">去扩列</Link>
                <Link to="/yuexi">去约戏</Link>
              </div>
            </div>
          ) : (
            <div className="mem-dock-bar">
              <div className="mem-avatar-dock">
                {others.map((skin) => {
                  const on = skin.id === active?.id;
                  const count = roomNotes.filter((n) => n.skinId === skin.id).length;
                  return (
                    <button
                      key={skin.id}
                      type="button"
                      className={`mem-token${on ? " is-on" : ""}`}
                      onClick={() => selectSkin(skin.id)}
                    >
                      <span className="mem-token-face">
                        <Face writerId={skin.writerId} src={skin.avatar} name={skin.name} size={32} />
                      </span>
                      <span className="mem-token-name">{skin.name}</span>
                      <span className="mem-token-badge">{count}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mem-deck-nav">
                <button type="button" className="mem-deck-btn" aria-label="上一张" onClick={() => step(-1)}>
                  ←
                </button>
                <span className="mem-deck-count">
                  {active ? `${padIndex(others.findIndex((s) => s.id === active.id) + 1)}/${padIndex(others.length)}` : "00/00"}
                </span>
                <button type="button" className="mem-deck-btn" aria-label="下一张" onClick={() => step(1)}>
                  →
                </button>
              </div>
            </div>
          )}

          {active ? (
            <section className={`mem-spot${swap ? " is-swap" : ""}`}>
              <div className="mem-spot-grid" aria-hidden="true" />
              <div className="mem-spot-top">
                <div className="mem-spot-avatar-wrap">
                  <div className="mem-spot-avatar">
                    <Face writerId={active.writerId} src={active.avatar} name={active.name} size={62} />
                  </div>
                  <div className="mem-spot-mood">{skinRooms[0] ? stageLabel(skinRooms[0].stage) : "还没有这一场"}</div>
                </div>
                <div className="mem-spot-id">
                  <div className="mem-spot-name-row">
                    <h2 className="mem-spot-name">{active.name}</h2>
                    <span className="mem-spot-meta">{subtitleFor(active, rooms.rows)}</span>
                  </div>
                  <div className="mem-spot-quote">{quoteFor(active)}</div>
                </div>
              </div>
              <div className="mem-spot-bottom">
                <div className="mem-hero-left">
                  <div className="mem-hero-count">
                    <span className="mem-hero-num">{padIndex(filtered.length)}</span>
                    <span className="mem-hero-sub">
                      {roomFilter === ALL_ROOMS ? "条记忆已归档" : "条来自这一场"}
                    </span>
                  </div>
                  <div className="mem-cta">
                    <button type="button" className="mem-cta-pill" onClick={openSheet}>
                      新增记忆
                    </button>
                    <button type="button" className="mem-cta-circle" aria-label="新增记忆" onClick={openSheet}>
                      +
                    </button>
                  </div>
                </div>
                <div className="mem-stamp" aria-hidden="true">
                  <svg className="mem-stamp-svg" viewBox="0 0 100 100">
                    <defs>
                      <path id="mem-stamp-path" d="M 50, 50 m -34, 0 a 34,34 0 1,1 68,0 a 34,34 0 1,1 -68,0" />
                    </defs>
                    <text fontSize="8.6" fontWeight="700" fill="currentColor" letterSpacing="2.4">
                      <textPath href="#mem-stamp-path">MEMORY ARCHIVE · KEEP ·</textPath>
                    </text>
                  </svg>
                  <span className="mem-stamp-core" />
                </div>
              </div>
            </section>
          ) : null}

          <WriterMemories writers={writers.rows.filter((w) => w.kind === "simulated")} notes={notes.rows} onChange={notes.reload} />

          {active ? (
            <>
              <div className="mem-section-label">
                <div className="mem-section-idx">
                  <span>01</span> 这一场
                </div>
              </div>
              <div className="mem-window-strip">
                <button
                  type="button"
                  className={`mem-win${roomFilter === ALL_ROOMS ? " is-on" : ""}`}
                  onClick={() => setRoomFilter(ALL_ROOMS)}
                >
                  <span className="mem-win-label">全部场</span>
                  <span className="mem-win-n">{totalForSkin}</span>
                </button>
                {skinRooms.map((room) => {
                  const count = roomNotes.filter((n) => n.skinId === active.id && n.roomId === room.id).length;
                  return (
                    <button
                      key={room.id}
                      type="button"
                      className={`mem-win${roomFilter === room.id ? " is-on" : ""}`}
                      onClick={() => setRoomFilter(room.id)}
                    >
                      <span className="mem-win-label">{roomLabel(room, skins.rows)}</span>
                      <span className="mem-win-n">{count}</span>
                    </button>
                  );
                })}
                {customPills.map((pill) => (
                  <button
                    key={pill.key}
                    type="button"
                    className={`mem-win${roomFilter === pill.key ? " is-on" : ""}`}
                    onClick={() => setRoomFilter(pill.key)}
                  >
                    <span className="mem-win-label">{pill.label}</span>
                    <span className="mem-win-n">{pill.count}</span>
                  </button>
                ))}
              </div>

              <div className="mem-section-label">
                <div className="mem-section-idx">
                  <span>02</span> 记忆明细
                </div>
              </div>
              <div className="mem-list">
                {filtered.length === 0 ? (
                  <div className="mem-empty-notes">
                    <strong>当前还没有匹配的记忆</strong>
                    <span>点底部「写入记忆」，为这张皮记下第一条。</span>
                  </div>
                ) : (
                  filtered.map((note, idx) => (
                    <article key={note.id} className={`mem-card${note.pinned ? " is-pinned" : ""}`}>
                      <div className="mem-card-top">
                        <div className="mem-badges">
                          <span className="mem-index">{padIndex(idx + 1)}</span>
                          <span className="mem-win-pill">{noteWindowLabel(note, rooms.rows, skins.rows)}</span>
                          <span className="mem-tag-pill">{note.tag}</span>
                        </div>
                        <div className="mem-card-actions">
                          <button
                            type="button"
                            className={`mem-icon-btn${note.pinned ? " is-pin" : ""}`}
                            aria-label={note.pinned ? "取消置顶" : "置顶"}
                            onClick={() => void togglePin(note)}
                          >
                            *
                          </button>
                          <button
                            type="button"
                            className="mem-icon-btn mem-del"
                            aria-label="删除"
                            onClick={() => setDeleteTarget(note)}
                          >
                            <X size={12} />
                          </button>
                        </div>
                      </div>
                      <div className="mem-content">{note.content}</div>
                      <MemoryDetails note={note} onChange={notes.reload} />
                      <div className="mem-footer">
                        <span>{note.pinned ? "已置顶" : "记忆片段"}</span>
                        <span>{formatWhen(note.createdAt)}</span>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </>
          ) : null}

          <div className="mem-dock-spacer" />
        </div>

        {deleteTarget ? <Modal onClose={() => setDeleteTarget(null)} spec={{
          icon: "lock", title: "删除这条记忆", summary: "删除后无法恢复，依赖这条记忆的整理结果会失效。",
          confirmLabel: "确认删除", onConfirm: () => removeNote(deleteTarget),
        }} /> : null}
        <FramePortal>
          <div className="mem-float">
            <div className="mem-float-status">
              <i className="mem-float-dot" aria-hidden="true" />
              <span>{dockStatus}</span>
            </div>
            <button type="button" className="mem-float-add" disabled={!active} onClick={openSheet}>
              写入记忆
            </button>
          </div>
        </FramePortal>

        {sheetOpen && active ? (
          <FramePortal>
            <button type="button" className="mem-sheet-back" aria-label="关闭" onClick={() => !busy && setSheetOpen(false)} />
            <div className="mem-sheet" role="dialog" aria-label="新增记忆">
              {busy ? <div className="mem-sheet-busy">正在写入…</div> : null}
              <div className="mem-sheet-handle" />
              <div className="mem-sheet-head">
                <h3>为 {active.name} 新增记忆</h3>
                <button type="button" className="mem-circle mem-sheet-x" aria-label="关闭" onClick={() => setSheetOpen(false)}>
                  <X size={14} />
                </button>
              </div>
              <div className="mem-form">
                <span className="mem-form-label">所属这一场</span>
                <div className="mem-chips">
                  {skinRooms.map((room) => (
                    <button
                      key={room.id}
                      type="button"
                      className={`mem-chip${sheetRoom === room.id ? " is-on" : ""}`}
                      onClick={() => setSheetRoom(room.id)}
                    >
                      {roomLabel(room, skins.rows)}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`mem-chip${sheetRoom === CUSTOM_ROOM ? " is-on" : ""}`}
                    onClick={() => setSheetRoom(CUSTOM_ROOM)}
                  >
                    自写窗口名
                  </button>
                </div>
                {sheetRoom === CUSTOM_ROOM ? (
                  <input
                    className="mem-custom-win"
                    value={customLabel}
                    onChange={(e) => setCustomLabel(e.target.value)}
                    placeholder="例如：码头夜班"
                  />
                ) : null}
              </div>
              <div className="mem-form">
                <span className="mem-form-label">记忆分类</span>
                <div className="mem-chips">
                  {TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`mem-chip${sheetTag === tag ? " is-on" : ""}`}
                      onClick={() => setSheetTag(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mem-form">
                <span className="mem-form-label">记忆内容</span>
                <textarea
                  className="mem-textarea"
                  value={sheetBody}
                  onChange={(e) => setSheetBody(e.target.value)}
                  placeholder="记下这一场里对方提到的细节、约定或习惯。"
                />
              </div>
              <button type="button" className="mem-submit" disabled={busy} onClick={() => void saveNote()}>
                确认写入记忆库
              </button>
            </div>
          </FramePortal>
        ) : null}

        {hint ? (
          <FramePortal>
            <div className="mem-toast" role="status">
              {hint}
              <button type="button" className="mem-toast-x" onClick={() => setHint(null)}>
                知道了
              </button>
            </div>
          </FramePortal>
        ) : null}
      </StoreGate>
    </AppPane>
  );
}

export default MemoryPage;
