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
import { useStoreList } from "@apps/_shared/useStore";
import { xifangData } from "@apps/xifang/data";
import { kernel } from "@kernel/context";
import { createId } from "@kernel/ids";
import type { ApplicationId } from "@kernel/ids";
import type { Skin, YuexiApplication, YuexiPost } from "@kernel/models";
import { SEED_IDS } from "@kernel/seed";
import { FramePortal } from "../../ui/FramePortal";
import { Modal, type ModalSpec } from "../../ui/Modal";
import { yuexiData } from "./data";
import { generateYuexiBatch } from "./generate";

type ThreadFilter = "all" | "open" | "joined";

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export function YuexiPage() {
  const navigate = useNavigate();
  const posts = useStoreList<YuexiPost>("yuexi_posts");
  const apps = useStoreList<YuexiApplication>("yuexi_applications");
  const skins = useStoreList<Skin>("kernel_skins");
  const [selected, setSelected] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notebook, setNotebook] = useState<YuexiPost | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [filter, setFilter] = useState<ThreadFilter>("all");
  const [now, setNow] = useState(() => new Date());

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

  function skinOf(post: YuexiPost) {
    return skins.rows.find((row) => row.id === post.skinId);
  }

  async function apply(post: YuexiPost, reasonText: string) {
    setBusy(true);
    setError(null);
    try {
      const existing = apps.rows.find(
        (row) => row.postId === post.id && row.fromWriterId === SEED_IDS.humanWriter,
      );
      if (existing?.status === "trying" || existing?.status === "formal") {
        const rooms = await xifangData.listRooms();
        const room = rooms.find((row) => row.fromPostId === post.id);
        if (room) {
          navigate(`/xifang/${room.id}`);
          return;
        }
      }
      const application: YuexiApplication = {
        id: existing?.id ?? createId<ApplicationId>("yap"),
        postId: post.id,
        fromWriterId: SEED_IDS.humanWriter,
        fromSkinId: SEED_IDS.humanSkin,
        reason: reasonText.trim(),
        status: "trying",
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      };
      await yuexiData.putApplication(application);
      await yuexiData.putPost({ ...post, filled: true });
      kernel.bus.publish({
        type: "yuexi.application.accepted",
        source: "yuexi",
        payload: {
          applicationId: application.id,
          postId: post.id,
          userSkinId: SEED_IDS.humanSkin,
          partnerSkinId: post.skinId,
          relation: post.relationWanted,
        },
      });
      apps.reload();
      posts.reload();
      await waitForRoom(post.id);
      const rooms = await xifangData.listRooms();
      const room = rooms.find((row) => row.fromPostId === post.id);
      if (!room) throw new Error("试戏房还没打开。再试一次。");
      navigate(`/xifang/${room.id}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      throw new Error(message);
    } finally {
      setBusy(false);
    }
  }

  function onReply(post: YuexiPost) {
    const existing = apps.rows.find(
      (row) => row.postId === post.id && row.fromWriterId === SEED_IDS.humanWriter,
    );
    if (existing?.status === "trying" || existing?.status === "formal") {
      void apply(post, existing.reason).catch(() => undefined);
      return;
    }
    const skin = skinOf(post);
    setModal({
      icon: "play",
      title: "应戏",
      summary: `${post.title} · ${skin?.name ?? "皮"}。留一句话，不会自动成为好友。`,
      placeholder: "你想怎么接这一出戏…",
      confirmLabel: "递出",
      cancelLabel: "取消",
      onConfirm: (reason) => apply(post, reason),
    });
  }

  function refreshBatch() {
    setBusy(true);
    setError(null);
    void generateYuexiBatch()
      .then(() => posts.reload())
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  }

  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const weekday = WEEKDAYS[now.getDay()] ?? "";
  const sideLabel = activeIndex % 2 === 0 ? "SIDE A" : "SIDE B";
  const latestSkin = latest ? skinOf(latest) : undefined;
  const listed = ordered.filter((post) => {
    const joined = joinedOf(post.id);
    if (filter === "open") return !post.filled && !joined;
    if (filter === "joined") return post.filled || joined;
    return true;
  });

  return (
    <AppPane appId="yuexi">
      <header className="yx-top">
        <div className="yx-pill">
          <span className="yx-pill-mark" aria-hidden="true">
            戏
          </span>
          <span className="yx-pill-label">约戏</span>
        </div>
        <button
          type="button"
          className="yx-icon-btn"
          disabled={busy}
          aria-label={busy ? "正在生成" : "刷新约戏磁带"}
          onClick={refreshBatch}
        >
          <RefreshIcon spinning={busy} />
        </button>
      </header>

      {error ? <p className="warn">{error}</p> : null}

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
          <p className="yx-empty-hint">还没有磁带。点右上角刷新，生成一盘约戏。</p>
        )}
      </section>

      <CassetteCarousel
        posts={ordered}
        skins={skins.rows}
        selectedId={selectedId}
        spinning={spinning}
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
          <button
            type="button"
            className={spinning ? "yx-btn-spin on" : "yx-btn-spin"}
            aria-pressed={spinning}
            aria-label={spinning ? "停止走带" : "转动磁带"}
            disabled={!activePost}
            onClick={() => setSpinning((cur) => !cur)}
          >
            <SpinIcon playing={spinning} />
          </button>
          {activePost ? (
            <>
              <button
                type="button"
                className="yx-btn-enter"
                disabled={busy}
                onClick={() => onReply(activePost)}
              >
                {joinedOf(activePost.id) ? "进入这一场" : "应戏"}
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
          <div className="yx-tabs" role="tablist" aria-label="筛选">
            {(
              [
                ["all", "全部"],
                ["open", "空位"],
                ["joined", "已应"],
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
        <div className="yx-threads">
          {listed.length === 0 ? (
            <p className="yx-empty-hint">这一栏暂时没有磁带。</p>
          ) : (
            listed.map((post) => {
              const skin = skinOf(post);
              const joined = joinedOf(post.id);
              const idx = ordered.findIndex((row) => row.id === post.id);
              const on = post.id === selectedId;
              return (
                <button
                  key={post.id}
                  type="button"
                  className={on ? "yx-thread on" : "yx-thread"}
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
                    {on && spinning ? (
                      <span className="yx-eq">
                        <i />
                        <i />
                        <i />
                      </span>
                    ) : null}
                  </span>
                  <span className="yx-thread-body">
                    <span className="yx-thread-top">
                      <span className="yx-thread-name">{post.title}</span>
                      <span className="yx-serial">#{padIndex(idx + 1)}</span>
                    </span>
                    <span className="yx-thread-bot">
                      <span className="yx-thread-skin">{skin?.name ?? "皮"}</span>
                      <span className="yx-thread-flag">
                        {post.filled || joined ? "已有人应" : "空位"}
                      </span>
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      </section>

      {modal ? <Modal spec={modal} busy={busy} onClose={() => setModal(null)} /> : null}
      {notebook ? (
        <SkinNotebook
          post={notebook}
          skin={skins.rows.find((row) => row.id === notebook.skinId)}
          onClose={() => setNotebook(null)}
        />
      ) : null}
    </AppPane>
  );
}

function CassetteCarousel({
  posts,
  skins,
  selectedId,
  spinning,
  onSelect,
}: {
  posts: YuexiPost[];
  skins: Skin[];
  selectedId: string | null;
  spinning: boolean;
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
          const style: CSSProperties = {
            transform: `translate3d(${offset * 72}%, ${abs * 10}px, ${-abs * 90}px) scale(${scale}) rotateY(${rotateY}deg) rotateZ(${rotateZ}deg)`,
            opacity: Math.max(0.22, 1 - abs * 0.45),
            zIndex: Math.round(40 - abs * 10),
            filter: abs > 0.35 ? `blur(${Math.min(2.5, (abs - 0.35) * 2.4)}px)` : "none",
          };
          return (
            <article
              key={post.id}
              className={`yx-cass yx-tint-${tint}${offset === 0 && spinning ? " is-spinning" : ""}`}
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
  return (
    <FramePortal>
      <div
        className="scrim"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <article className="notebook" role="dialog" aria-modal="true" aria-labelledby="nb-title">
          <div className="notebook-body">
            <p className="notebook-kicker">人设笔记</p>
            <h3 id="nb-title">{skin?.name ?? "未署名的皮"}</h3>
            <p className="notebook-line">
              <span>镜中我</span>
              {skin?.mirror ?? skin?.summary ?? post.premise}
            </p>
            <p className="notebook-line">
              <span>口吻</span>
              {skin?.voice ?? "—"}
            </p>
            <p className="notebook-line">
              <span>想要的关系</span>
              {post.relationWanted}
            </p>
            <p className="notebook-line">
              <span>场次</span>
              {post.title}
            </p>
            <p className="notebook-line">
              <span>前提</span>
              {post.premise}
            </p>
          </div>
          <div className="r">
            <button type="button" className="pill" onClick={onClose}>
              合上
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

function waitForRoom(postId: string) {
  return new Promise<void>((resolve) => {
    const started = Date.now();
    const tick = async () => {
      const rooms = await xifangData.listRooms();
      if (rooms.some((row) => row.fromPostId === postId) || Date.now() - started > 2000) {
        resolve();
        return;
      }
      window.setTimeout(() => void tick(), 50);
    };
    void tick();
  });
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

function SpinIcon({ playing }: { playing: boolean }) {
  if (playing) {
    return (
      <svg className="yx-svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <rect x="6" y="5" width="4" height="14" rx="1" />
        <rect x="14" y="5" width="4" height="14" rx="1" />
      </svg>
    );
  }
  return (
    <svg className="yx-svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 5.5v13l11-6.5z" />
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
