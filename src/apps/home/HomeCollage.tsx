import { useMemo, useRef, type PointerEvent } from "react";
import { Link } from "react-router-dom";
import { combineStoreStatus, useStoreList } from "@apps/_shared/useStore";
import type {
  InboxItem,
  KuoliePost,
  PlayRecord,
  PlayRoom,
  RoomMessage,
  Skin,
  Writer,
  YuexiPost,
} from "@kernel/models";
import { SEED_IDS } from "@kernel/seed";
import { GlassIcon, type GlassIconName } from "../../ui/GlassIcon";
import { ArrowUpRight, Settings } from "../../ui/icons";
import "./home-collage.css";

const CAL_CELLS = Array.from({ length: 24 }, (_, i) => String(i + 1));
const METEORS = [0, 6.5, 13, 19.5];

function newest<T extends { createdAt: string }>(rows: T[]): T | undefined {
  return [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

function clip(text: string, n: number) {
  const t = text.trim();
  if (t.length <= n) return t;
  return `${t.slice(0, n)}…`;
}

function otherSkin(room: PlayRoom, skins: Skin[]): Skin | undefined {
  const left = skins.find((s) => s.id === room.leftSkinId);
  const right = skins.find((s) => s.id === room.rightSkinId);
  if (left?.writerId === SEED_IDS.humanWriter) return right;
  if (right?.writerId === SEED_IDS.humanWriter) return left;
  return right ?? left;
}

function reduceMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function FloatMark({
  src,
  glass,
  className,
}: {
  src?: string;
  glass?: GlassIconName;
  className: string;
}) {
  return (
    <span className={`home-collage-mark ${className}`} aria-hidden="true">
      {src ? <img src={src} alt="" /> : glass ? <GlassIcon name={glass} size={42} /> : null}
    </span>
  );
}

export function HomeCollage() {
  const rooms = useStoreList<PlayRoom>("xifang_rooms");
  const messages = useStoreList<RoomMessage>("xifang_messages");
  const skins = useStoreList<Skin>("kernel_skins");
  const posts = useStoreList<YuexiPost>("yuexi_posts");
  const feed = useStoreList<KuoliePost>("kuolie_posts");
  const writers = useStoreList<Writer>("kernel_writers");
  const inbox = useStoreList<InboxItem>("messages_inbox");
  const records = useStoreList<PlayRecord>("xilu_records");

  const status = combineStoreStatus(
    rooms.status,
    messages.status,
    skins.status,
    posts.status,
    feed.status,
    writers.status,
    inbox.status,
    records.status,
  );
  const loading = status === "loading";

  const openFormal = useMemo(
    () =>
      rooms.rows
        .filter((r) => r.stage === "formal" && r.status === "open")
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [rooms.rows],
  );
  const hero = openFormal[0];
  const heroEmpty = !loading && !hero;
  const heroSkin = hero ? otherSkin(hero, skins.rows) : undefined;
  const heroQuote = useMemo(() => {
    if (!hero) return "";
    const line = newest(
      messages.rows.filter(
        (m) =>
          m.roomId === hero.id &&
          m.layer === "in-character" &&
          m.writerId !== SEED_IDS.humanWriter,
      ),
    );
    return line?.body.trim() ?? "";
  }, [hero, messages.rows]);
  const sceneCount = hero?.scenes?.length ?? 0;
  const heroTo = hero ? `/xifang/${hero.id}` : "/xifang";

  const peekNames = useMemo(() => {
    const writerName = (id: string) => writers.rows.find((w) => w.id === id)?.cn.trim() ?? "";
    const fromFeed = [...feed.rows]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((p) => (p.cn ?? writerName(p.writerId)).trim())
      .filter(Boolean);
    const fromWriters = writers.rows
      .filter((w) => w.kind === "simulated")
      .map((w) => w.cn.trim())
      .filter(Boolean);
    const seen = new Set<string>();
    const out: string[] = [];
    for (const name of [...fromFeed, ...fromWriters]) {
      if (seen.has(name)) continue;
      seen.add(name);
      out.push(name);
      if (out.length >= 2) break;
    }
    return out;
  }, [feed.rows, writers.rows]);
  const kuolieEmpty = !loading && peekNames.length === 0;

  const latestYuexi = newest(posts.rows);
  const yuexiEmpty = !loading && !latestYuexi;
  const yuexiDay = latestYuexi
    ? new Date(latestYuexi.createdAt).getDate()
    : new Date().getDate();

  const unread = inbox.rows.filter((item) => !item.read).length;
  const xiluCount = records.rows.length;
  const xiluEmpty = !loading && xiluCount === 0;

  const fxRef = useRef<HTMLDivElement>(null);

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (reduceMotion()) return;
    const layer = fxRef.current;
    if (!layer) return;
    const x = e.clientX;
    const y = e.clientY;
    const ripple = document.createElement("div");
    ripple.className = "home-collage-ripple";
    ripple.style.left = `${x}px`;
    ripple.style.top = `${y}px`;
    layer.appendChild(ripple);
    window.setTimeout(() => ripple.remove(), 950);
    for (let i = 0; i < 3; i++) {
      const spark = document.createElement("span");
      spark.className = "home-collage-spark";
      spark.style.left = `${x}px`;
      spark.style.top = `${y}px`;
      const angle = Math.random() * Math.PI * 2;
      const dist = 26 + Math.random() * 28;
      spark.style.setProperty("--tx", `${Math.cos(angle) * dist}px`);
      spark.style.setProperty("--ty", `${Math.sin(angle) * dist - 14}px`);
      layer.appendChild(spark);
      window.setTimeout(() => spark.remove(), 820);
    }
  }

  const bandRight = loading ? "…" : `${openFormal.length} 场对戏中`;

  const folderTag = kuolieEmpty
    ? "去逛逛"
    : loading
      ? "…"
      : feed.rows.length
        ? `${feed.rows.length} 则帖`
        : writers.rows.filter((w) => w.kind === "simulated").length
          ? `${writers.rows.filter((w) => w.kind === "simulated").length} 位写手`
          : "去逛逛";

  const peekSlots = [
    { key: "p1", label: peekNames[0] ?? "", empty: !peekNames[0] },
    { key: "p2", label: peekNames[1] ?? "?", empty: !peekNames[1] },
  ];

  return (
    <div className="home-collage" onPointerDown={onPointerDown}>
      <div className="home-collage-ambient" aria-hidden="true">
        <div className="home-collage-orb home-collage-orb-1" />
        <div className="home-collage-orb home-collage-orb-2" />
        <div className="home-collage-orb home-collage-orb-3" />
        <div className="home-collage-meteors">
          {METEORS.map((delay) => (
            <i key={delay} className="home-collage-meteor" style={{ animationDelay: `${delay}s` }} />
          ))}
        </div>
      </div>
      <div className="home-collage-calgrid" aria-hidden="true">
        {CAL_CELLS.map((n) => (
          <span key={n}>{n}</span>
        ))}
      </div>
      <div className="home-collage-fx" ref={fxRef} aria-hidden="true" />

      <main className="home-collage-shell">
        <header className="home-collage-masthead">
          <div className="home-collage-slab" aria-hidden="true" />
          <div className="home-collage-brand">
            <div className="home-collage-kicker">
              <span className="home-collage-spin" aria-hidden="true" />
              <span>PASSING STAR</span>
            </div>
            <div className="home-collage-titlewrap">
              <h1 className="home-collage-zh">过点星</h1>
              <span className="home-collage-script">Starry</span>
            </div>
          </div>
          <div className="home-collage-tools">
            <Link
              className="home-collage-mail"
              to="/messages"
              aria-label={unread > 0 ? `来信 ${unread} 封未读` : "来信 · 信箱空着"}
            >
              <span>来信</span>
              <span className={`home-collage-mailn${unread === 0 ? " empty" : ""}`}>{unread}</span>
            </Link>
            <Link className="home-collage-gear" to="/settings" aria-label="设置">
              <Settings size={16} />
            </Link>
          </div>
        </header>

        <section className="home-collage-band">
          <span className="home-collage-meta-tl">{heroEmpty ? "01 / READY" : "01 / ACTIVE"}</span>
          <span className="home-collage-meta-tr">{bandRight}</span>
          <div className="home-collage-giant" aria-hidden="true">
            <span>DU</span>
            <span>XI</span>
          </div>
          <FloatMark glass="chat" className="mark-hero" />
          <Link className={`home-collage-hero${heroEmpty ? " is-empty" : ""}`} to={heroTo}>
            <span className="home-collage-vector" aria-hidden="true">
              <i className="tl" />
              <i className="tr" />
              <i className="bl" />
              <i className="br" />
            </span>
            {hero ? (
              <>
                <div className="home-collage-badge">
                  {heroSkin?.name ?? "对戏"}
                  {heroQuote ? " · 有新戏文" : " · 正式场"}
                </div>
                <div className="home-collage-htitle">对戏 · {heroSkin?.name ?? "正式场"}</div>
                <div className="home-collage-hsub">
                  {heroQuote ? `“${clip(heroQuote, 36)}”` : "还没有对方戏文"}
                </div>
                <div className="home-collage-hcta">
                  <span>{sceneCount ? `续写 · ${sceneCount} 幕` : "点进这场"}</span>
                  <ArrowUpRight size={14} />
                </div>
              </>
            ) : (
              <>
                <div className="home-collage-badge">尚无进行中的戏场</div>
                <div className="home-collage-htitle">点亮第一场对戏</div>
                <div className="home-collage-hsub">写下第一句开场白，或去扩列广场寻找同频搭档</div>
                <div className="home-collage-hcta">
                  <span>发起新对戏</span>
                  <ArrowUpRight size={14} />
                </div>
              </>
            )}
          </Link>
        </section>

        <section className="home-collage-split">
          <Link className="home-collage-folder" to="/kuolie">
            <FloatMark src="./icons/kuolie.png" className="mark-folder" />
            {peekSlots.map((slot, i) => (
              <div
                key={slot.key}
                className={`home-collage-peek peek-${i + 1}${slot.empty ? " empty-peek" : ""}`}
              >
                {slot.label}
              </div>
            ))}
            <div className="home-collage-folderbody">
              <div className="home-collage-foldername">扩列</div>
              <div className="home-collage-foldersub">
                {kuolieEmpty ? "去偶遇第一位星友" : "同频星友大厅"}
              </div>
              <span className="home-collage-folderpill">{folderTag}</span>
            </div>
          </Link>

          <Link className="home-collage-cal" to="/yuexi">
            <FloatMark src="./icons/yuexi.png" className="mark-cal" />
            <div className="home-collage-caltop">
              <span>约戏</span>
              <span>
                {yuexiEmpty
                  ? "空闲"
                  : latestYuexi
                    ? new Date(latestYuexi.createdAt).toLocaleDateString("zh-CN", {
                        month: "2-digit",
                        day: "2-digit",
                      })
                    : ""}
              </span>
            </div>
            <div className="home-collage-calday">{yuexiDay}</div>
            <div className="home-collage-calsub">
              {loading ? "…" : latestYuexi ? latestYuexi.title : "暂无预约 · 点击插旗"}
            </div>
          </Link>
        </section>

        <Link className="home-collage-xilu" to="/xilu">
          <div className="home-collage-xilutxt">
            <strong>戏录 · LOG</strong>
            <span>
              {loading
                ? "…"
                : xiluEmpty
                  ? "还没有归档故事 · 等待你的第一篇"
                  : `已收录 ${xiluCount} 篇完整对戏归档`}
            </span>
            <p className="home-collage-deco">STILL WAITING FOR THE FIRST CUT</p>
            <p className="home-collage-deco">KEEP THE LAST SCENE ON PAPER</p>
          </div>
          <div className="home-collage-xilu-side">
            <FloatMark glass="file" className="mark-xilu" />
            <div className="home-collage-fan" aria-hidden="true">
              <div className={`home-collage-fm fm-1${xiluEmpty ? " is-blank" : ""}`} />
              <div className={`home-collage-fm fm-2${xiluEmpty ? " is-blank" : ""}`} />
              <div className={`home-collage-fm fm-3${xiluEmpty ? " is-blank" : ""}`}>
                {String(xiluCount).padStart(2, "0")}
              </div>
            </div>
          </div>
        </Link>

        <footer className="home-collage-floatfoot">
          <div className="home-collage-tags">
            <Link className="home-collage-tag tag-a is-loud" to="/worldbook">
              设定集
            </Link>
            <Link className="home-collage-tag tag-c is-loud" to="/me">
              <img src="./icons/me.png" alt="" />
              我的
            </Link>
          </div>
          <div className="home-collage-stamp" aria-hidden="true">
            <svg className="home-collage-stamp-svg" viewBox="0 0 100 100">
              <defs>
                <path id="home-collage-stamp-path" d="M 50, 50 m -34, 0 a 34,34 0 1,1 68,0 a 34,34 0 1,1 -68,0" />
              </defs>
              <text fontSize="8.4" fontWeight="700" fill="currentColor" letterSpacing="2.2">
                <textPath href="#home-collage-stamp-path">PASSING · STAR · 2026 ·</textPath>
              </text>
            </svg>
            <span className="home-collage-stamp-core" />
          </div>
        </footer>
      </main>
    </div>
  );
}
