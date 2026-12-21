import { Link, useNavigate, useParams } from "react-router-dom";
import { AppPane } from "@apps/_shared/AppPane";
import { useStoreList } from "@apps/_shared/useStore";
import type { PlayRoom, RoomMessage, Skin } from "@kernel/models";
import { LlmError } from "@kernel/llm";
import { useEffect, useMemo, useRef, useState } from "react";
import { kernel } from "@kernel/context";
import { xifangData } from "./data";
import { messagesForRoom, rerollLastInCharacter, sendInCharacter, sendOutOfCharacter } from "./play";
import { SEED_IDS } from "@kernel/seed";
import { Berry } from "../../ui/Berry";
import { trackGlassLight } from "../../ui/GlassIcon";
import { PaperHeader } from "../../ui/PaperHeader";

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
  const ordered = [...rooms.rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <AppPane appId="xifang">
      <PaperHeader
        title="对戏"
        rotate={-30}
        lede="只放正在进行的这一场。点进去，才是正文。"
      />
      {rooms.error ? <p className="warn">{rooms.error}</p> : null}
      {ordered.length === 0 ? (
        <p className="empty">
          还没有开场。去<Link to="/yuexi">约戏</Link>回一帖，守灯人会接下并开试戏。
        </p>
      ) : (
        <div className="list">
          {ordered.map((room, index) => {
            const thread = messages.rows
              .filter((row) => row.roomId === room.id)
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
            const last = thread.at(-1);
            const ooc = thread.filter((row) => row.layer === "out-of-character").length;
            const otherId =
              room.leftSkinId === SEED_IDS.humanSkin ? room.rightSkinId : room.leftSkinId;
            const mineId =
              room.leftSkinId === SEED_IDS.humanSkin || room.rightSkinId === SEED_IDS.humanSkin
                ? SEED_IDS.humanSkin
                : room.rightSkinId;
            return (
              <Link
                key={room.id}
                className="card gl scene"
                to={`/xifang/${room.id}`}
                style={{ animationDelay: `${index * 70}ms` }}
                onPointerMove={trackGlassLight}
              >
                <div className="scene-berry">
                  <Berry size={96} rotate={spin(room.id)} />
                </div>
                <div>
                  <h3>{room.relation}</h3>
                  <p className="bio">
                    {nameOf(otherId)} · 你演{nameOf(mineId)}
                    <br />
                    {room.stage === "try" ? "试戏" : "正式场"}
                    {last ? ` · ${clip(last.body)}` : " · 还没有人开口"}
                  </p>
                </div>
                {ooc > 0 ? <span className="oo">皮下商量 {ooc}</span> : <span />}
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
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const names = useMemo(() => new Map(skins.rows.map((skin) => [skin.id, skin.name])), [skins.rows]);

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
  }, [messages, busy]);

  async function onSend() {
    if (!room || busy) return;
    const text = draft.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      if (ooc) await sendOutOfCharacter(room, text);
      else await sendInCharacter(room, text);
      setDraft("");
      await reloadMessages();
    } catch (err) {
      setError(err instanceof LlmError ? err.message : String(err));
      await reloadMessages();
    } finally {
      setBusy(false);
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
      <div className="chat">
        <div className="ttl">
          <Link className="back-list" to="/xifang">
            ‹ 这一场
          </Link>
          <h2>{room.relation}</h2>
          <p>
            与 {otherName} · 你演{mineName}。{room.stage === "try" ? "试戏" : "正式场"}。点“皮下”可以跳出戏来商量。
          </p>
          {room.stage === "try" ? (
            <button type="button" className="pill" onClick={() => void promote()}>
              开正式场
            </button>
          ) : null}
        </div>
        <div aria-live="polite">
          {messages.map((msg) => {
            const mine =
              msg.layer === "out-of-character"
                ? msg.writerId === SEED_IDS.humanWriter
                : msg.skinId === SEED_IDS.humanSkin;
            const kind = msg.layer === "out-of-character" ? "ooc" : "";
            return (
              <div key={msg.id} className={`m ${kind} ${mine ? "me" : ""}`.trim()}>
                <div className="bubble">{msg.body}</div>
              </div>
            );
          })}
          {busy && !ooc ? (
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
        {error ? (
          <p className="warn">
            {error}{" "}
            <button
              type="button"
              className="pill"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                setError(null);
                void rerollLastInCharacter(room)
                  .then(() => reloadMessages())
                  .catch((err) => setError(err instanceof LlmError ? err.message : String(err)))
                  .finally(() => setBusy(false));
              }}
            >
              重来
            </button>
          </p>
        ) : null}
      </div>
      <form
        className="compose"
        onSubmit={(event) => {
          event.preventDefault();
          void onSend();
        }}
      >
        <textarea
          rows={2}
          value={draft}
          disabled={busy}
          placeholder={ooc ? "写给对方写作者，不进戏" : `以${mineName}说话`}
          aria-label={ooc ? "皮下商量" : "戏文"}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button
          type="button"
          className={ooc ? "pill on" : "pill"}
          aria-pressed={ooc}
          disabled={busy}
          onClick={() => setOoc((value) => !value)}
        >
          皮下
        </button>
        <button
          type="button"
          className="pill"
          disabled={busy || ooc}
          onClick={() => {
            setBusy(true);
            setError(null);
            void rerollLastInCharacter(room)
              .then(() => reloadMessages())
              .catch((err) => setError(err instanceof LlmError ? err.message : String(err)))
              .finally(() => setBusy(false));
          }}
        >
          重来
        </button>
        <button className="pill pri" type="submit" disabled={busy || !draft.trim()}>
          {busy && !ooc ? "对方正在写…" : "发送"}
        </button>
      </form>
    </AppPane>
  );
}

function clip(text: string) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > 42 ? `${flat.slice(0, 42)}…` : flat;
}

function spin(id: string) {
  let n = 0;
  for (const ch of id) n += ch.charCodeAt(0);
  return (n % 7) * 12 - 30;
}

export default XifangPage;
