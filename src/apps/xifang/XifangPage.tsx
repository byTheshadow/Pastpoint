import { Link, useNavigate, useParams } from "react-router-dom";
import { AppPane } from "@apps/_shared/AppPane";
import { useStoreList } from "@apps/_shared/useStore";
import type { PlayRoom, RoomMessage, Skin } from "@kernel/models";
import { LlmError } from "@kernel/llm";
import { useEffect, useMemo, useRef, useState } from "react";
import { kernel } from "@kernel/context";
import { xifangData } from "./data";
import {
  messagesForRoom,
  persistUserLine,
  requestReply,
  rerollLastInCharacter,
  sendOutOfCharacter,
  type PlayQuote,
} from "./play";
import { SEED_IDS } from "@kernel/seed";
import { Quote, RotateCcw, Send, Sparkles, Trash2, X } from "../../ui/icons";
import { WriterMark } from "../../ui/WriterMark";

export function XifangPage() {
  const { roomId } = useParams();
  if (roomId) return <RoomScreen roomId={roomId} />;
  return <RoomList />;
}

function RoomList() {
  const rooms = useStoreList<PlayRoom>("xifang_rooms");
  const messages = useStoreList<RoomMessage>("xifang_messages");
  const skins = useStoreList<Skin>("kernel_skins");
  const nameOf = (id: string) => skins.rows.find((skin) => skin.id === id)?.name ?? "皮";
  const writerOf = (id: string) => skins.rows.find((skin) => skin.id === id)?.writerId ?? id;
  const ordered = [...rooms.rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <AppPane appId="xifang">
      <header className="xf-list-head">
        <h1>对戏</h1>
        <p>只放正在进行的这一场。点进去，才是正文。</p>
      </header>
      {rooms.error ? <p className="warn">{rooms.error}</p> : null}
      {ordered.length === 0 ? (
        <p className="empty xf-empty">
          还没有开场。去<Link to="/yuexi">约戏</Link>回一帖，守灯人会接下并开试戏。
        </p>
      ) : (
        <div className="xf-list">
          {ordered.map((room) => {
            const thread = messages.rows
              .filter((row) => row.roomId === room.id)
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
            const last = thread.at(-1);
            const otherId =
              room.leftSkinId === SEED_IDS.humanSkin ? room.rightSkinId : room.leftSkinId;
            const mineId =
              room.leftSkinId === SEED_IDS.humanSkin || room.rightSkinId === SEED_IDS.humanSkin
                ? SEED_IDS.humanSkin
                : room.rightSkinId;
            return (
              <Link key={room.id} className="xf-row" to={`/xifang/${room.id}`}>
                <div className="xf-pair" aria-hidden="true">
                  <WriterMark writerId={writerOf(otherId)} size={40} delay={40} />
                  <WriterMark writerId={writerOf(mineId)} size={32} delay={120} />
                </div>
                <div className="xf-row-copy">
                  <h3>
                    {nameOf(otherId)}
                    <span> · 你演{nameOf(mineId)}</span>
                  </h3>
                  <p>{last ? clip(last.body) : "还没有人开口"}</p>
                </div>
                <span className={room.stage === "try" ? "xf-stage" : "xf-stage is-formal"}>
                  {room.stage === "try" ? "试戏" : "正式场"}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </AppPane>
  );
}

function RoomScreen({ roomId }: { roomId: string }) {
  const navigate = useNavigate();
  const rooms = useStoreList<PlayRoom>("xifang_rooms");
  const skins = useStoreList<Skin>("kernel_skins");
  const [room, setRoom] = useState<PlayRoom | null>(null);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [ooc, setOoc] = useState(false);
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [quote, setQuote] = useState<PlayQuote | null>(null);
  const [openActsId, setOpenActsId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const names = useMemo(() => new Map(skins.rows.map((skin) => [skin.id, skin.name])), [skins.rows]);
  const writerOf = (id: string) => skins.rows.find((skin) => skin.id === id)?.writerId ?? id;

  async function reloadMessages() {
    setMessages(await messagesForRoom(roomId));
  }

  useEffect(() => {
    let alive = true;
    void (async () => {
      const found = rooms.rows.find((row) => row.id === roomId) ?? (await xifangData.getRoom(roomId));
      if (!alive) return;
      if (!found) {
        setMissing(true);
        setRoom(null);
        return;
      }
      setMissing(false);
      setRoom(found);
      await reloadMessages();
    })();
    return () => {
      alive = false;
    };
  }, [roomId, rooms.rows]);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    endRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "end" });
  }, [messages, generating]);

  useEffect(() => {
    if (!error) return;
    const id = window.setTimeout(() => setError(null), 5000);
    return () => window.clearTimeout(id);
  }, [error]);

  useEffect(() => {
    setOpenActsId(null);
  }, [roomId]);

  useEffect(() => {
    function hide(event: PointerEvent) {
      const node = event.target as HTMLElement | null;
      if (node?.closest(".bubble") || node?.closest(".trial-msg-acts")) return;
      setOpenActsId(null);
    }
    window.addEventListener("pointerdown", hide);
    return () => window.removeEventListener("pointerdown", hide);
  }, []);

  function fail(err: unknown) {
    if (err instanceof LlmError && err.kind === "config") {
      setError("还没有接通模型。去设置里填接口、密钥和模型。");
      return;
    }
    setError(err instanceof Error ? err.message : String(err));
  }

  async function onPersist() {
    if (!room || busy) return;
    const text = draft.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      if (ooc) await sendOutOfCharacter(room, text, quote ?? undefined);
      else await persistUserLine(room, text, quote ?? undefined);
      setDraft("");
      setQuote(null);
      await reloadMessages();
    } catch (err) {
      fail(err);
      await reloadMessages();
    } finally {
      setBusy(false);
    }
  }

  async function onSpark() {
    if (!room || generating) return;
    setGenerating(true);
    setError(null);
    try {
      await requestReply(room);
      await reloadMessages();
    } catch (err) {
      fail(err);
      await reloadMessages();
    } finally {
      setGenerating(false);
    }
  }

  async function promote() {
    if (!room || room.stage !== "try") return;
    const next = { ...room, stage: "formal" as const };
    await xifangData.putRoom(next);
    kernel.bus.publish({
      type: "xifang.room.promoted",
      source: "xifang",
      payload: { roomId: room.id, fromPostId: room.fromPostId },
    });
    setRoom(next);
    rooms.reload();
  }

  if (!room && !missing) {
    return (
      <AppPane appId="xifang" tone="chat">
        <p className="muted pad-note">正在打开这一场…</p>
      </AppPane>
    );
  }

  if (!room) {
    return (
      <AppPane appId="xifang">
        <p className="warn pad-note">没有这场。</p>
        <button type="button" className="pill" onClick={() => navigate("/xifang")}>
          回到对戏
        </button>
      </AppPane>
    );
  }

  const otherId = room.leftSkinId === SEED_IDS.humanSkin ? room.rightSkinId : room.leftSkinId;
  const mineName = names.get(SEED_IDS.humanSkin) ?? "末班乘客";
  const otherName = names.get(otherId) ?? "皮";

  return (
    <AppPane appId="xifang" tone="chat">
      <div className="chat xf-chat">
        <header className="xf-head">
          <Link className="xf-back" to="/xifang" aria-label="回到对戏">
            ‹
          </Link>
          <div className="xf-head-pair" aria-hidden="true">
            <WriterMark writerId={writerOf(otherId)} size={36} delay={0} />
            <WriterMark writerId={writerOf(SEED_IDS.humanSkin)} size={28} delay={80} />
          </div>
          <div className="xf-head-copy">
            <h2>
              {otherName}
              <span> · {mineName}</span>
            </h2>
            <p>
              {room.relation} · {room.stage === "try" ? "试戏" : "正式场"}
            </p>
          </div>
          {room.stage === "try" ? (
            <button type="button" className="pill" onClick={() => void promote()}>
              开正式场
            </button>
          ) : null}
        </header>
        <div aria-live="polite">
          {messages.map((msg) => {
            const mine =
              msg.layer === "out-of-character"
                ? msg.writerId === SEED_IDS.humanWriter
                : msg.skinId === SEED_IDS.humanSkin;
            const otherPlay = msg.layer === "in-character" && !mine;
            const kind = msg.layer === "out-of-character" ? "ooc" : "";
            return (
              <div
                key={msg.id}
                className={`m ${kind} ${mine ? "me" : ""}${openActsId === msg.id ? " is-open" : ""}`.trim()}
              >
                <div
                  className="bubble"
                  onClick={() => setOpenActsId((cur) => (cur === msg.id ? null : msg.id))}
                >
                  {msg.quote ? (
                    <div className="trial-quote">
                      <span>{msg.quote.name || "引用"}</span>
                      {clip(msg.quote.body)}
                    </div>
                  ) : null}
                  {msg.body}
                </div>
                <div className="trial-msg-acts">
                  <button
                    type="button"
                    className="trial-ico"
                    aria-label="引用"
                    onClick={() => {
                      setQuote({
                        body: msg.body,
                        writerId: msg.writerId,
                        name: mine ? mineName : otherName,
                      });
                      setOpenActsId(null);
                    }}
                  >
                    <Quote size={14} strokeWidth={1.8} />
                  </button>
                  {otherPlay ? (
                    <button
                      type="button"
                      className="trial-ico"
                      aria-label="重来"
                      disabled={generating}
                      onClick={() => {
                        setGenerating(true);
                        setError(null);
                        void rerollLastInCharacter(room, msg.id)
                          .then(() => {
                            setOpenActsId(null);
                            return reloadMessages();
                          })
                          .catch(fail)
                          .finally(() => setGenerating(false));
                      }}
                    >
                      <RotateCcw size={14} strokeWidth={1.8} />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="trial-ico"
                    aria-label="删除"
                    disabled={busy || generating}
                    onClick={() => {
                      void xifangData.deleteMessage(msg.id).then(() => reloadMessages());
                    }}
                  >
                    <Trash2 size={14} strokeWidth={1.8} />
                  </button>
                </div>
              </div>
            );
          })}
          {generating ? (
            <div className="m">
              <div className="bubble">
                <span className="typing">
                  <span />
                  <span />
                  <span />
                </span>
              </div>
            </div>
          ) : null}
          <div ref={endRef} />
        </div>
      </div>
      <form
        className="compose xf-compose"
        onSubmit={(event) => {
          event.preventDefault();
          void onPersist();
        }}
      >
        {quote ? (
          <div className="trial-quote-chip xf-quote-chip">
            <div>
              <b>{quote.name}</b>
              <p>{clip(quote.body)}</p>
            </div>
            <button type="button" className="trial-ico" aria-label="取消引用" onClick={() => setQuote(null)}>
              <X size={14} strokeWidth={2} />
            </button>
          </div>
        ) : null}
        {error ? (
          <p className="trial-toast" role="alert">
            {error}{" "}
            {error.includes("设置") ? <Link to="/settings">打开设置</Link> : null}
          </p>
        ) : null}
        <div className="xf-compose-row">
          <textarea
            rows={2}
            value={draft}
            placeholder={ooc ? "写给对方写作者，不进戏" : `以${mineName}说话`}
            aria-label={ooc ? "皮下商量" : "戏文"}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button
            type="button"
            className={ooc ? "xf-ooc on" : "xf-ooc"}
            aria-pressed={ooc}
            onClick={() => setOoc((value) => !value)}
          >
            皮下
          </button>
          <button
            type="submit"
            className="trial-ico pri"
            aria-label="只发送这句话"
            disabled={busy || !draft.trim()}
          >
            <Send size={16} strokeWidth={1.9} />
          </button>
          <button
            type="button"
            className="trial-ico pri"
            aria-label="请对方回复"
            disabled={generating || ooc}
            onClick={() => void onSpark()}
          >
            <Sparkles size={16} strokeWidth={1.9} />
          </button>
        </div>
      </form>
    </AppPane>
  );
}

function clip(text: string) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > 42 ? `${flat.slice(0, 42)}…` : flat;
}

export default XifangPage;
