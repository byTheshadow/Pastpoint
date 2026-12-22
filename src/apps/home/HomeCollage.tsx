import { useEffect, useMemo, useRef, useState } from "react";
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
import { Settings } from "../../ui/icons";
import "./home-collage.css";

const WHISPERS = [
  "✦ 过点星只路过，不催场",
  "✦ 正式场才会停在主卡上",
  "✦ 空着也可以先去扩列或约戏",
  "✦ TAP：星不说话，只记这一拍",
];

const CAL_CELLS = Array.from({ length: 24 }, (_, i) => String(i + 1));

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

  const latestYuexi = newest(posts.rows);
  const yuexiDay = latestYuexi
    ? new Date(latestYuexi.createdAt).getDate()
    : new Date().getDate();

  const unread = inbox.rows.filter((item) => !item.read).length;
  const xiluCount = records.rows.length;

  const [toast, setToast] = useState<string | null>(null);
  const [wIdx, setWIdx] = useState(0);
  const toastTimer = useRef(0);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  function whisper() {
    setToast(WHISPERS[wIdx]);
    setWIdx((i) => (i + 1) % WHISPERS.length);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2100);
  }

  const bandRight = loading
    ? "…"
    : openFormal.length
      ? `${openFormal.length} 场对戏中`
      : "暂无正式场";

  const folderTag = loading
    ? "…"
    : feed.rows.length
      ? `${feed.rows.length} 则帖`
      : writers.rows.filter((w) => w.kind === "simulated").length
        ? `${writers.rows.filter((w) => w.kind === "simulated").length} 位写手`
        : "空";

  return (
    <div className="home-collage">
      <div className="home-collage-ambient" aria-hidden="true">
        <div className="home-collage-orb home-collage-orb-1" />
        <div className="home-collage-orb home-collage-orb-2" />
      </div>
      <div className="home-collage-calgrid" aria-hidden="true">
        {CAL_CELLS.map((n) => (
          <span key={n}>{n}</span>
        ))}
      </div>
      <div className={`home-collage-toast${toast ? " is-on" : ""}`} role="status">
        {toast}
      </div>

      <main className="home-collage-shell">
        <header className="home-collage-masthead">
          <div className="home-collage-slab" aria-hidden="true" />
          <div className="home-collage-brand">
            <div className="home-collage-kicker">+ PASSING STAR</div>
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
              {unread > 0 ? <span className="home-collage-mailn">{unread}</span> : null}
            </Link>
            <Link className="home-collage-gear" to="/settings" aria-label="设置">
              <Settings size={16} />
            </Link>
          </div>
        </header>

        <section className="home-collage-band">
          <span className="home-collage-meta-tl">01 / ACTIVE</span>
          <span className="home-collage-meta-tr">{bandRight}</span>
          <div className="home-collage-giant" aria-hidden="true">
            <span>DU</span>
            <span>XI</span>
          </div>
          <Link className="home-collage-hero" to={heroTo}>
            <span className="home-collage-vector" aria-hidden="true">
              <i className="tl" />
              <i className="tr" />
              <i className="bl" />
              <i className="br" />
            </span>
            {hero ? (
              <>
                <div className="home-collage-badge">
                  ● {heroSkin?.name ?? "对戏"}
                  {heroQuote ? " 有新戏文" : " · 正式场"}
                </div>
                <div className="home-collage-htitle">对戏 · {heroSkin?.name ?? "正式场"}</div>
                <div className="home-collage-hsub">
                  {heroQuote ? `“${clip(heroQuote, 36)}”` : "还没有对方戏文"}
                </div>
                <div className="home-collage-hcta">
                  <span>{sceneCount ? `续写 · ${sceneCount} 幕` : "点进这场"}</span>
                  <span>↗</span>
                </div>
              </>
            ) : (
              <>
                <div className="home-collage-badge">● 对戏</div>
                <div className="home-collage-htitle">对戏</div>
                <div className="home-collage-hsub">还没有正式场</div>
                <div className="home-collage-hcta">
                  <span>点进对戏</span>
                  <span>↗</span>
                </div>
              </>
            )}
          </Link>
        </section>

        <section className="home-collage-split">
          <Link className="home-collage-folder" to="/kuolie">
            {peekNames[0] ? <div className="home-collage-peek peek-1">{peekNames[0]}</div> : null}
            {peekNames[1] ? <div className="home-collage-peek peek-2">{peekNames[1]}</div> : null}
            <div className="home-collage-folderbody">
              <div className="home-collage-foldername">扩列</div>
              <div className="home-collage-foldersub">同频星友大厅</div>
              <span className="home-collage-folderpill">{folderTag}</span>
            </div>
          </Link>

          <Link className="home-collage-cal" to="/yuexi">
            <div className="home-collage-caltop">
              <span>约戏</span>
              <span>{latestYuexi ? new Date(latestYuexi.createdAt).toLocaleDateString("zh-CN", { month: "2-digit", day: "2-digit" }) : ""}</span>
            </div>
            <div className="home-collage-calday">{yuexiDay}</div>
            <div className="home-collage-calsub">
              {loading ? "…" : latestYuexi ? latestYuexi.title : "还没有约戏帖"}
            </div>
          </Link>
        </section>

        <Link className="home-collage-xilu" to="/xilu">
          <div className="home-collage-xilutxt">
            <strong>戏录 · LOG</strong>
            <span>
              {loading
                ? "…"
                : xiluCount
                  ? `已收录 ${xiluCount} 篇完整对戏归档`
                  : "还没有收录"}
            </span>
          </div>
          <div className="home-collage-fan" aria-hidden="true">
            <div className="home-collage-fm fm-1" />
            <div className="home-collage-fm fm-2" />
            <div className="home-collage-fm fm-3">{String(xiluCount).padStart(2, "0")}</div>
          </div>
        </Link>

        <footer className="home-collage-keys">
          <div className="home-collage-keyrow">
            <Link className="home-collage-mech" to="/worldbook">
              ✳ 设定集
            </Link>
            <Link className="home-collage-mech" to="/me">
              ☺ 我的
            </Link>
          </div>
          <button type="button" className="home-collage-space" onClick={whisper}>
            ✦ 过点星 · TAP FOR STAR WHISPER ✦
          </button>
        </footer>
      </main>
    </div>
  );
}
