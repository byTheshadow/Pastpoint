import { journalOperation } from "@kernel/eventJournal";
import { db } from "@kernel/storage";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useNavigate } from "react-router-dom";
import { AppPane } from "@apps/_shared/AppPane";
import "./yuexi-color.css";
import { combineStoreStatus, StoreGate, useStoreList } from "@apps/_shared/useStore";
import { kernel } from "@kernel/context";
import { createId } from "@kernel/ids";
import type { ApplicationId, SkinId } from "@kernel/ids";

import type { PlayRoom, Skin, YuexiApplication, YuexiPost } from "@kernel/models";
import { SEED_IDS } from "@kernel/seed";
import {
  composeMirror,
  packSkinFields,
  skinBackground,
  skinExtra,
  skinHistory,
  SKIN_PLACEHOLDERS,
} from "@kernel/skin";
import { FramePortal } from "../../ui/FramePortal";
import { yuexiData } from "./data";
import { generateYuexiBatch } from "./generate";
import { waitForRoom } from "./waitForRoom";

type ThreadFilter = "all" | "latest";

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export function YuexiPage() {
  const navigate = useNavigate();
  const posts = useStoreList<YuexiPost>("yuexi_posts");
  const apps = useStoreList<YuexiApplication>("yuexi_applications");
  const skins = useStoreList<Skin>("kernel_skins");
  const rooms = useStoreList<PlayRoom>("xifang_rooms");
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notebook, setNotebook] = useState<YuexiPost | null>(null);
  const [briefing, setBriefing] = useState<YuexiPost | null>(null);
  const [pendingDelete, setPendingDelete] = useState<YuexiPost | null>(null);
  const [filter, setFilter] = useState<ThreadFilter>("all");
  const [now, setNow] = useState(() => new Date());
  const [statusHint, setStatusHint] = useState<string | null>(null);

  const ordered = useMemo(
    () => [...posts.rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [posts.rows],
  );
  const latest = ordered[ordered.length - 1] ?? null;
  const selectedId =
    selected && ordered.some((row) => row.id === selected) ? selected : (latest?.id ?? null);
  const activeIndex = ordered.findIndex((row) => row.id === selectedId);
  const activePost = activeIndex >= 0 ? ordered[activeIndex] : null;

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(id);
  }, []);

  function joinedOf(postId: string) {
    return apps.rows.some(
      (row) =>
        row.postId === postId &&
        row.fromWriterId === SEED_IDS.humanWriter &&
        (row.status === "trying" || row.status === "formal"),
    );
  }

  function formalRoomOf(postId: string) {
    return rooms.rows.find(
      (row) =>
        row.fromPostId === postId &&
        row.stage === "formal" &&
        row.status === "open",
    );
  }

  function openRoomOf(postId: string) {
    return rooms.rows.find(row => row.fromPostId === postId && row.status === "open");
  }

  function isFormalTape(postId: string) {
    if (formalRoomOf(postId)) return true;
    return apps.rows.some(
      (row) =>
        row.postId === postId &&
        row.fromWriterId === SEED_IDS.humanWriter &&
        row.status === "formal",
    );
  }

  function skinOf(post: YuexiPost) {
    return skins.rows.find((row) => row.id === post.skinId);
  }

  function refreshBatch() {
    setBusy(true);
    setError(null);
    setStatusHint("正在书写…");
    void generateYuexiBatch()
      .then(() => posts.reload())
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => {
        setBusy(false);
        setStatusHint(null);
      });
  }

  async function removePost(post: YuexiPost, confirmed = false) {
    if (isFormalTape(post.id) && !confirmed) {
      setPendingDelete(post);
      return;
    }
    setError(null);
    await yuexiData.deletePost(post.id);
    if (selected === post.id) setSelected(null);
    if (briefing?.id === post.id) setBriefing(null);
    if (notebook?.id === post.id) setNotebook(null);
    posts.reload();
  }

  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const weekday = WEEKDAYS[now.getDay()] ?? "";
  const sideLabel = activeIndex % 2 === 0 ? "SIDE A" : "SIDE B";
  const latestSkin = latest ? skinOf(latest) : undefined;
  const listed = useMemo(() => {
    if (filter === "latest") {
      return [...ordered].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return ordered;
  }, [ordered, filter]);

  const storeStatus = combineStoreStatus(
    posts.status,
    apps.status,
    skins.status,
    rooms.status,
  );

  return (
    <AppPane appId="yuexi">
      <header className="yx-top">
        <button
          type="button"
          className="yx-icon-btn"
          disabled={busy || storeStatus !== "ready"}
          aria-label={busy ? "正在书写…" : "刷新约戏磁带"}
          onClick={refreshBatch}
        >
          <RefreshIcon spinning={busy} />
        </button>
      </header>

      {statusHint ? <p className="yx-status">{statusHint}</p> : null}
      {error ? <p className="warn">{error}</p> : null}

      <StoreGate
        status={storeStatus}
        onRetry={() => {
          posts.reload();
          apps.reload();
          skins.reload();
          rooms.reload();
        }}
      >
      <section className="yx-stage-head">
        <div className="yx-time-row">
          <div className="yx-clock-wrap">
            <div className="yx-clock">
              {hh}:{mm}
            </div>
            <div className="yx-date">
              {weekday} · {ordered.length ? sideLabel : "SIDE —"}
            </div>
          </div>
          {activePost ? (
            <div className="yx-chapter">
              #{padIndex(activeIndex + 1)} · {activePost.style}
            </div>
          ) : null}
        </div>
        {latest ? (
          <button
            type="button"
            className="yx-last"
            onClick={() => setSelected(latest.id)}
          >
            <span
              className={`yx-last-av yx-tint-${latestIndexTint(ordered.length)}`}
              aria-hidden="true"
            >
              {(latestSkin?.name ?? "皮").slice(0, 1)}
            </span>
            <span className="yx-last-body">
              <span className="yx-last-meta">
                <span className="yx-last-sender">
                  {latestSkin?.name ?? "皮"}
                  <span className="yx-last-tag">{latest.title}</span>
                </span>
                <span className="yx-last-time">{timeOf(latest.createdAt)}</span>
              </span>
              <span className="yx-last-text">{latest.premise}</span>
            </span>
            <span className="yx-last-go" aria-hidden="true">
              ↗
            </span>
          </button>
        ) : (
          <p className="yx-empty-hint">还没有约戏。点右上角刷新，或等以后自己发一盘。</p>
        )}
      </section>

      <CassetteCarousel
        posts={ordered}
        skins={skins.rows}
        selectedId={selectedId}
        onSelect={setSelected}
      />

      <div className="yx-controls">
        <div className="yx-dots" role="tablist" aria-label="磁带">
          {ordered.map((post, index) => (
            <button
              key={post.id}
              type="button"
              role="tab"
              aria-selected={post.id === selectedId}
              aria-label={`第 ${index + 1} 盘 ${post.title}`}
              className={post.id === selectedId ? "yx-dot on" : "yx-dot"}
              onClick={() => setSelected(post.id)}
            />
          ))}
        </div>
        <div className="yx-control-btns">
          {activePost ? (
            <>
              <button
                type="button"
                className="yx-btn-enter"
                onClick={() => setBriefing(activePost)}
              >
                投递
              </button>
              <button
                type="button"
                className="yx-btn-skin"
                onClick={() => setNotebook(activePost)}
              >
                看人设
              </button>
            </>
          ) : null}
        </div>
      </div>

      <section className="yx-sheet">
        <div className="yx-handle" aria-hidden="true" />
        <div className="yx-sheet-head">
          <div className="yx-sheet-title">
            <span>磁带目录</span>
            <span className="yx-count">{listed.length}</span>
          </div>
          <div className="yx-tabs" role="tablist" aria-label="排序">
            {(
              [
                ["all", "全部"],
                ["latest", "最新"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                className={filter === key ? "yx-tab on" : "yx-tab"}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="yx-threads" key={filter}>
          {listed.length === 0 ? (
            <p className="yx-empty-hint">
              {ordered.length === 0 ? "目录是空的。" : "这一栏没有符合筛选的约戏。"}
            </p>
          ) : (
            listed.map((post, listIndex) => {
              const skin = skinOf(post);
              const joined = joinedOf(post.id);
              const idx = ordered.findIndex((row) => row.id === post.id);
              const on = post.id === selectedId;
              return (
                <div
                  key={post.id}
                  className={on ? "yx-thread on" : "yx-thread"}
                  style={{ "--yx-stagger": `${listIndex * 42}ms` } as CSSProperties}
                >
                  <button
                    type="button"
                    className="yx-thread-main"
                    onClick={() => setSelected(post.id)}
                  >
                    <span
                      className={`yx-spine yx-tint-${idx % 2 === 0 ? "cyan" : "lime"}`}
                      aria-hidden="true"
                    />
                    <span
                      className={`yx-thread-av yx-tint-${idx % 2 === 0 ? "cyan" : "lime"}`}
                      aria-hidden="true"
                    >
                      {(skin?.name ?? "皮").slice(0, 1)}
                    </span>
                    <span className="yx-thread-body">
                      <span className="yx-thread-top">
                        <span className="yx-thread-name">{post.title}</span>
                        <span className="yx-serial">#{padIndex(idx + 1)}</span>
                      </span>
                      <span className="yx-thread-bot">
                        <span className="yx-thread-skin">{skin?.name ?? "皮"}</span>
                        <span className="yx-thread-flag">
                          {post.filled || joined ? "已投递" : "空位"}
                        </span>
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="yx-thread-del"
                    aria-label={`删除 ${post.title}`}
                    onClick={() => void removePost(post).catch((err) => {
                      setError(err instanceof Error ? err.message : String(err));
                    })}
                  >
                    <TrashMark />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>

      {notebook ? (
        <SkinNotebook
          post={notebook}
          skin={skins.rows.find((row) => row.id === notebook.skinId)}
          onClose={() => setNotebook(null)}
        />
      ) : null}
      {briefing ? (
        <ReplyBriefing
          post={briefing}
          partner={skins.rows.find((row) => row.id === briefing.skinId)}
          existingApp={apps.rows.find(
            (row) =>
              row.postId === briefing.id && row.fromWriterId === SEED_IDS.humanWriter,
          )}
          existingSkin={skins.rows.find((row) => {
            const app = apps.rows.find(
              (row) =>
                row.postId === briefing.id && row.fromWriterId === SEED_IDS.humanWriter,
            );
            return app ? row.id === app.fromSkinId : false;
          })}
          formalRoom={openRoomOf(briefing.id) ?? null}
          onClose={() => setBriefing(null)}
          onEntered={() => {
            apps.reload();
            posts.reload();
            skins.reload();
            rooms.reload();
          }}
          onNavigate={(roomId) => navigate(`/xifang/${roomId}`)}
        />
      ) : null}
      {pendingDelete ? (
        <DeleteTapeDialog
          post={pendingDelete}
          onClose={() => setPendingDelete(null)}
          onConfirm={async () => {
            const target = pendingDelete;
            setPendingDelete(null);
            await removePost(target, true);
          }}
        />
      ) : null}
      </StoreGate>
    </AppPane>
  );
}

function CassetteCarousel({
  posts,
  skins,
  selectedId,
  onSelect,
}: {
  posts: YuexiPost[];
  skins: Skin[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const stageRef = useRef<HTMLElement | null>(null);
  const drag = useRef<{ id: number; x: number; moved: boolean } | null>(null);
  const skipClick = useRef(false);
  const activeIndex = posts.findIndex((row) => row.id === selectedId);

  function go(delta: number) {
    if (!posts.length || activeIndex < 0) return;
    const next = Math.max(0, Math.min(posts.length - 1, activeIndex + delta));
    onSelect(posts[next].id);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    drag.current = { id: event.pointerId, x: event.clientX, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    if (Math.abs(event.clientX - start.x) > 12) start.moved = true;
  }

  function onPointerUp(event: ReactPointerEvent<HTMLElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    skipClick.current = start.moved || Math.abs(dx) > 48;
    drag.current = null;
    if (Math.abs(dx) > 48) go(dx < 0 ? 1 : -1);
  }

  function onWheel(event: React.WheelEvent<HTMLElement>) {
    if (Math.abs(event.deltaX) < 18 && Math.abs(event.deltaY) < 18) return;
    event.preventDefault();
    const stage = stageRef.current;
    if (!stage || stage.dataset.wheelLock) return;
    stage.dataset.wheelLock = "1";
    window.setTimeout(() => {
      delete stage.dataset.wheelLock;
    }, 260);
    go(event.deltaX > 0 || event.deltaY > 0 ? 1 : -1);
  }

  return (
    <section
      ref={stageRef}
      className="yx-stage"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
    >
      <div className="yx-track">
        {posts.map((post, index) => {
          const offset = activeIndex < 0 ? index : index - activeIndex;
          const abs = Math.abs(offset);
          const skin = skins.find((row) => row.id === post.skinId);
          const tint = index % 2 === 0 ? "cyan" : "lime";
          const scale = Math.max(0.76, 1 - abs * 0.17);
          const rotateY = Math.max(-28, Math.min(28, offset * -22));
          const rotateZ = offset * -5.5 + (offset === 0 ? -2.2 : 0);
          const lift = offset === 0 ? -6 : abs * 10;
          const style: CSSProperties = {
            transform: `translate3d(${offset * 72}%, ${lift}px, ${-abs * 90}px) scale(${scale}) rotateY(${rotateY}deg) rotateZ(${rotateZ}deg)`,
            opacity: Math.max(0.22, 1 - abs * 0.45),
            zIndex: Math.round(40 - abs * 10),
            filter: abs > 0.35 ? `blur(${Math.min(2.5, (abs - 0.35) * 2.4)}px)` : "none",
          };
          return (
            <article
              key={post.id}
              className={`yx-cass yx-tint-${tint}${offset === 0 ? " is-front" : ""}`}
              style={style}
              onClick={() => {
                if (skipClick.current) {
                  skipClick.current = false;
                  return;
                }
                if (offset !== 0) onSelect(post.id);
              }}
            >
              <CassetteFace
                post={post}
                skinName={skin?.name ?? "皮"}
                serial={padIndex(index + 1)}
                side={index % 2 === 0 ? "A" : "B"}
              />
            </article>
          );
        })}
      </div>
    </section>
  );
}

function CassetteFace({
  post,
  skinName,
  serial,
  side,
}: {
  post: YuexiPost;
  skinName: string;
  serial: string;
  side: "A" | "B";
}) {
  return (
    <div className="yx-shell">
      <span className="yx-sheen" aria-hidden="true" />
      <div className="yx-innards" aria-hidden="true">
        <div className="yx-cavity" />
        <div className="yx-spool left" />
        <div className="yx-spool right" />
      </div>
      <span className="yx-screw tl" aria-hidden="true" />
      <span className="yx-screw tr" aria-hidden="true" />
      <span className="yx-screw bl" aria-hidden="true" />
      <span className="yx-screw br" aria-hidden="true" />
      <span className="yx-screw bm" aria-hidden="true" />
      <div className="yx-label">
        <div className="yx-label-top">
          <div className="yx-label-meta">
            <span className="yx-brand">约戏</span>
            <span>#{serial}</span>
          </div>
          <h3>{post.title}</h3>
        </div>
        <div className="yx-label-mid">
          <div className="yx-window">
            <span className="yx-reel" aria-hidden="true">
              <ReelGear />
            </span>
            <p className="yx-rel">{post.relationWanted}</p>
            <span className="yx-reel" aria-hidden="true">
              <ReelGear />
            </span>
          </div>
          <div className="yx-side">
            <span>
              SIDE
              <br />
              {side}
            </span>
          </div>
        </div>
        <p className="yx-label-bot">
          {post.style} · {skinName}
        </p>
      </div>
      <div className="yx-bridge" aria-hidden="true">
        <span />
        <span className="sq" />
        <i />
        <span className="sq" />
        <span />
      </div>
    </div>
  );
}

function SkinNotebook({
  post,
  skin,
  onClose,
}: {
  post: YuexiPost;
  skin?: Skin;
  onClose: () => void;
}) {
  const name = skin?.name ?? "未署名的皮";
  const mark = name.slice(0, 1);
  return (
    <FramePortal>
      <div
        className="scrim yx-skin-scrim"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <article className="yx-skin" role="dialog" aria-modal="true" aria-labelledby="yx-skin-title">
          <i className="yx-skin-glow yx-skin-glow-a" aria-hidden="true" />
          <i className="yx-skin-glow yx-skin-glow-b" aria-hidden="true" />
          <i className="yx-skin-grid" aria-hidden="true" />
          <header className="yx-skin-top">
            <span className="yx-skin-pill">
              <i className="yx-skin-live" aria-hidden="true" />
              本场人设
              <em>// 01</em>
            </span>
            <button type="button" className="yx-skin-close" aria-label="收起" onClick={onClose}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </header>
          <div className="yx-skin-scroll">
            <section className="yx-skin-hero">
              <div className="yx-skin-beacon">
                <span className="yx-skin-ring" aria-hidden="true" />
                <span className="yx-skin-av" aria-hidden="true">
                  {mark}
                </span>
              </div>
              <div className="yx-skin-who">
                <div className="yx-skin-name-row">
                  <h2 id="yx-skin-title">{name}</h2>
                  {post.style ? <span className="yx-skin-tag">{post.style}</span> : null}
                </div>
                <p className="yx-skin-meta">
                  <span>{post.relationWanted || "同行"}</span>
                  {post.title ? (
                    <>
                      <span className="yx-skin-slash">/</span>
                      <span>{post.title}</span>
                    </>
                  ) : null}
                </p>
              </div>
            </section>
            <div className="yx-skin-hairline" aria-hidden="true" />
            <PartnerSkinFields skin={skin} />
          </div>
          <footer className="yx-skin-dock">
            <button type="button" className="yx-skin-fold" onClick={onClose}>
              收起
            </button>
          </footer>
        </article>
      </div>
    </FramePortal>
  );
}

function PartnerSkinFields({ skin, nested = false }: { skin?: Skin; nested?: boolean }) {
  const background = skin ? skinBackground(skin) : "";
  const history = skin ? skinHistory(skin) : "";
  const extra = skin ? skinExtra(skin) : "";
  const mirror = skin ? composeMirror(skin) : "";
  const hasParts = Boolean(background || history || extra);
  if (!skin) {
    return <p className="yx-skin-empty">这盘磁带还没有皮。</p>;
  }
  if (!hasParts) {
    return (
      <section className={nested ? "yx-brief-skin-plain" : "yx-skin-lore"}>
        {nested ? null : (
          <p className="yx-skin-label">
            <span>01</span>
            镜中我
          </p>
        )}
        <p className="yx-skin-copy">{mirror || "还没有镜中我。"}</p>
      </section>
    );
  }
  return (
    <div className="yx-brief-skin yx-skin-fields">
      {background ? (
        <section className="yx-skin-lore">
          <p className="yx-skin-label">
            {nested ? null : <span>01</span>}
            背景
          </p>
          <p className="yx-skin-copy">{background}</p>
        </section>
      ) : null}
      {history ? (
        <section className="yx-skin-lore">
          <p className="yx-skin-label">
            {nested ? null : <span>02</span>}
            经历
          </p>
          <p className="yx-skin-copy">{history}</p>
        </section>
      ) : null}
      {extra ? (
        <section className={nested ? "yx-skin-lore" : "yx-skin-strip"}>
          {nested ? (
            <>
              <p className="yx-skin-label">补充</p>
              <p className="yx-skin-copy">{extra}</p>
            </>
          ) : (
            <>
              <div>
                <p className="yx-skin-label">
                  <span>03</span>
                  补充
                </p>
                <p className="yx-skin-note">{extra}</p>
              </div>
              <span className="yx-skin-bars" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </span>
            </>
          )}
        </section>
      ) : null}
    </div>
  );
}

function ReplyBriefing({
  post,
  partner,
  existingApp,
  existingSkin,
  formalRoom,
  onClose,
  onEntered,
  onNavigate,
}: {
  post: YuexiPost;
  partner?: Skin;
  existingApp?: YuexiApplication;
  existingSkin?: Skin;
  formalRoom: PlayRoom | null;
  onClose: () => void;
  onEntered: () => void;
  onNavigate: (roomId: string) => void;
}) {
  const [name, setName] = useState(existingSkin?.name ?? "");
  const [background, setBackground] = useState(existingSkin ? skinBackground(existingSkin) : "");
  const [history, setHistory] = useState(existingSkin ? skinHistory(existingSkin) : "");
  const [extra, setExtra] = useState(existingSkin ? skinExtra(existingSkin) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [committed, setCommitted] = useState(existingApp?.status === "trying" || existingApp?.status === "formal");
  const canEnter = Boolean(formalRoom);

  useEffect(() => {
    if (existingApp?.status === "trying" || existingApp?.status === "formal") setCommitted(true);
  }, [existingApp?.status]);

  async function confirm() {
    if (formalRoom) {
      onNavigate(formalRoom.id);
      return;
    }
    if (committed) {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const room = await waitForRoom(post.id);
        if (room) onNavigate(room.id);
        else setNotice("已投递，试戏场正在打开，请稍后进入。");
      } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
      finally { setBusy(false); }
      return;
    }
    const trimmed = name.trim();
    if (!trimmed) {
      setError("先写自己皮的名字。");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const userSkin = packSkinFields({
        id: existingSkin?.id ?? createId<SkinId>("skn"),
        writerId: SEED_IDS.humanWriter,
        name: trimmed,
        background,
        history,
        extra,
        avatar: existingSkin?.avatar,
        isMain: existingSkin?.isMain ?? false,
      });

      const application: YuexiApplication = {
        id: existingApp?.id ?? createId<ApplicationId>("yap"),
        postId: post.id,
        fromWriterId: SEED_IDS.humanWriter,
        fromSkinId: userSkin.id,
        reason: "",
        status: "trying",
        createdAt: existingApp?.createdAt ?? new Date().toISOString(),
      };
      await kernel.bus.publishCommitted("yuexi", {
        type: "yuexi.application.accepted", source: "yuexi",
        payload: { applicationId: application.id, postId: post.id, userSkinId: userSkin.id,
          partnerSkinId: post.skinId, relation: post.relationWanted, stage: "try" },
      }, entry => db.atomic("kernel", [
        { store: "kernel_skins", put: userSkin },
        { store: "yuexi_applications", put: application },
        { store: "yuexi_posts", put: { ...post, filled: true } },
        journalOperation(entry),
      ], undefined, { store: "yuexi_posts", id: post.id, value: post }));
      setCommitted(true);
      onEntered();
      const room = await waitForRoom(post.id);
      if (room) onNavigate(room.id);
      else setNotice("已投递，试戏场正在打开，请稍后进入。");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FramePortal>
      <div
        className="scrim yx-brief-scrim"
        onClick={(event) => {
          if (event.target === event.currentTarget && !busy) onClose();
        }}
      >
        <article className="yx-brief" role="dialog" aria-modal="true" aria-labelledby="yx-brief-title">
          <i className="yx-skin-glow yx-skin-glow-a" aria-hidden="true" />
          <i className="yx-skin-glow yx-skin-glow-b" aria-hidden="true" />
          <i className="yx-skin-grid" aria-hidden="true" />
          <header className="yx-skin-top">
            <span className="yx-skin-pill">
              <i className="yx-skin-live" aria-hidden="true" />
              约戏简报
              <em>// 投递</em>
            </span>
          </header>
          <div className="yx-brief-body">
            <section className="yx-skin-hero yx-brief-play">
              <div className="yx-skin-who">
                <div className="yx-skin-name-row">
                  <h3 id="yx-brief-title">{post.title}</h3>
                  {post.style ? <span className="yx-skin-tag">{post.style}</span> : null}
                </div>
                <p className="yx-skin-meta">
                  <span>{post.relationWanted || "同行"}</span>
                </p>
              </div>
            </section>
            <div className="yx-skin-hairline" aria-hidden="true" />
            <section className="yx-skin-lore">
              <p className="yx-skin-label">
                <span>01</span>
                前提 · PREMISE
              </p>
              <p className="yx-skin-copy">{post.premise}</p>
            </section>
            <section className="yx-brief-partner">
              <p className="yx-skin-label">
                <span>02</span>
                对方的设定 · {partner?.name ?? "未署名"}
              </p>
              <PartnerSkinFields skin={partner} nested />
            </section>
            {canEnter ? null : (
              <form className="yx-brief-form" onSubmit={(event) => event.preventDefault()}>
                <p className="yx-skin-label">
                  <span>03</span>
                  你的设定
                </p>
                <label>
                  名字
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={24}
                    placeholder={SKIN_PLACEHOLDERS.name}
                    disabled={busy}
                  />
                </label>
                <label>
                  背景
                  <textarea
                    value={background}
                    onChange={(event) => setBackground(event.target.value)}
                    rows={3}
                    placeholder={SKIN_PLACEHOLDERS.background}
                    disabled={busy}
                  />
                </label>
                <label>
                  经历
                  <textarea
                    value={history}
                    onChange={(event) => setHistory(event.target.value)}
                    rows={3}
                    placeholder={SKIN_PLACEHOLDERS.history}
                    disabled={busy}
                  />
                </label>
                <label>
                  补充
                  <textarea
                    value={extra}
                    onChange={(event) => setExtra(event.target.value)}
                    rows={3}
                    placeholder={SKIN_PLACEHOLDERS.extra}
                    disabled={busy}
                  />
                </label>
              </form>
            )}
            {error ? <p className="yx-brief-error">{error}</p> : null}
            {notice ? <p role="status">{notice}</p> : null}
          </div>
          <div className="yx-brief-dock">
            <button type="button" className="yx-brief-ghost" disabled={busy} onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="yx-brief-go"
              disabled={busy}
              onClick={() => void confirm()}
            >
              {busy ? "请稍等…" : canEnter ? "进入这一场" : committed ? "查看试戏场" : "确认投递"}
            </button>
          </div>
        </article>
      </div>
    </FramePortal>
  );
}

function DeleteTapeDialog({
  post,
  onClose,
  onConfirm,
}: {
  post: YuexiPost;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <FramePortal>
      <div
        className="scrim yx-brief-scrim"
        onClick={(event) => {
          if (event.target === event.currentTarget && !busy) onClose();
        }}
      >
        <article className="yx-brief" role="dialog" aria-modal="true" aria-labelledby="yx-del-title">
          <div className="yx-brief-body">
            <p className="yx-brief-kicker">拿掉磁带</p>
            <h3 id="yx-del-title">{post.title}</h3>
            <div className="yx-brief-glass">
              <p>这场已经正式开场。确定从广场目录里删掉这盘磁带？对戏房还在。</p>
            </div>
            {error ? <p className="yx-brief-error">{error}</p> : null}
          </div>
          <div className="yx-brief-dock">
            <button type="button" className="yx-brief-ghost" disabled={busy} onClick={onClose}>
              留下
            </button>
            <button type="button" className="yx-brief-go" disabled={busy} onClick={() => void confirm()}>
              {busy ? "请稍等…" : "删除"}
            </button>
          </div>
        </article>
      </div>
    </FramePortal>
  );
}

function padIndex(n: number) {
  return String(n).padStart(3, "0");
}

function timeOf(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function latestIndexTint(count: number) {
  if (count <= 0) return "cyan";
  return (count - 1) % 2 === 0 ? "cyan" : "lime";
}

function RefreshIcon({ spinning }: { spinning: boolean }) {
  return (
    <svg
      className={spinning ? "yx-svg is-busy" : "yx-svg"}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12a9 9 0 1 1-2.3-6" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

function TrashMark() {
  return (
    <svg
      className="yx-svg"
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 7h16" />
      <path d="M9 7V5h6v2" />
      <path d="M6 7l1 13h10l1-13" />
    </svg>
  );
}

function ReelGear() {
  return (
    <svg className="yx-gear" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11z" />
      <path d="M11 4h2v3h-2zM11 17h2v3h-2zM4 11h3v2H4zM17 11h3v2h-3zM6.3 6.3l2.1 2.1-1.4 1.4-2.1-2.1zM17 17l-2.1-2.1 1.4-1.4 2.1 2.1zM17.7 6.3l-2.1 2.1 1.4 1.4 2.1-2.1zM7 17l2.1-2.1-1.4-1.4-2.1 2.1z" />
    </svg>
  );
}

export default YuexiPage;
