import "./chat-settings.css";
import { journalOperation } from "@kernel/eventJournal";
import { db } from "@kernel/storage";
import { NewRoom } from "./NewRoom";


import { roomMessagePage } from "./data";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AppPane } from "@apps/_shared/AppPane";
import { combineStoreStatus, StoreGate, useStoreList } from "@apps/_shared/useStore";
import { useRoomPreviews } from "@apps/_shared/useRoomPreviews";
import type { MeProfile, PlayRoom, PlayScene, RoomMessage, Skin } from "@kernel/models";
import { LlmError } from "@kernel/llm";
import { useEffect, useMemo, useRef, useState } from "react";
import { kernel } from "@kernel/context";
import { xifangData } from "./data";
import {
  appendScene,
  deleteRoom,
  userSkinForRoom,
  saveRoom,
  removeRoomMessage,
  messagesForRoom,
  persistUserLine,
  requestReply,
  rerollLastInCharacter,
  type PlayQuote,
} from "./play";
import { SEED_IDS } from "@kernel/seed";
import { ChevronDown, ChevronLeft, Plus, Quote, RotateCcw, Send, Settings, Sparkles, Trash2, X } from "../../ui/icons";
import { Face } from "../../ui/Face";
import { FramePortal } from "../../ui/FramePortal";
import { Modal, type ModalSpec } from "../../ui/Modal";

import { formatPlayMessage } from "./messageFormat";
import { readChatPreferences } from "./chatPreferences";
import { readTypingStyles, typingStyles, TypingIndicator } from "./typingStyles";

export function XifangPage() {
  const { roomId } = useParams();
  if (roomId) return <RoomScreen roomId={roomId} />;
  return <RoomList />;
}

function RoomList() {
  const rooms = useStoreList<PlayRoom>("xifang_rooms");
  const { rows: previews } = useRoomPreviews(rooms.rows.map(r => r.id), 1);
  const skins = useStoreList<Skin>("kernel_skins");
  const profiles = useStoreList<MeProfile>("me_profile");
  const nameOf = (id: string) => skins.rows.find((skin) => skin.id === id)?.name ?? "皮";
  const ordered = [...rooms.rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const plazaSrc = profiles.rows[0]?.plazaAvatar?.trim() || undefined;
  const plazaNick = profiles.rows[0]?.nick;

  return (
    <AppPane appId="xifang">
      <Link className="kl-home" to="/">
        返回主页
      </Link>
      <header className="xf-list-head">
        <h1>对戏</h1>
        <p>只放正在进行的这一场。点进去，才是正文。</p>
        <NewRoom skins={skins.rows} />
      </header>
      <StoreGate
        status={combineStoreStatus(rooms.status, skins.status, profiles.status)}
        onRetry={() => {
          rooms.reload();

          skins.reload();
          profiles.reload();
        }}
      >
        {rooms.error ? <p className="warn">{rooms.error}</p> : null}
        {ordered.length === 0 ? (
          <p className="empty xf-empty">
            还没有开场。去<Link to="/yuexi">约戏</Link>回一帖，守灯人会接下并开试戏。
          </p>
        ) : (
          <div className="xf-list">
            {ordered.map((room) => {
              const thread = previews
                .filter((row) => row.roomId === room.id)
                .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
              const last = thread.at(-1);
              const mineId = userSkinForRoom(room);
              const otherId = room.leftSkinId === mineId ? room.rightSkinId : room.leftSkinId;
              const otherSkin = skins.rows.find((skin) => skin.id === otherId)
                ?? [room.skinSnapshots?.left, room.skinSnapshots?.right].find(skin => skin?.id === otherId);
              const mineSkin = skins.rows.find((skin) => skin.id === mineId)
                ?? [room.skinSnapshots?.left, room.skinSnapshots?.right].find(skin => skin?.id === mineId);
              return (
                <Link key={room.id} className="xf-row" to={`/xifang/${room.id}`}>
                  <div className="xf-pair" aria-hidden="true">
                    <span className="xf-list-av is-lg">
                      <PlayFace skin={otherSkin} plazaSrc={plazaSrc} plazaNick={plazaNick} size={40} delay={40} />
                    </span>
                    <span className="xf-list-av is-sm">
                      <PlayFace skin={mineSkin} plazaSrc={plazaSrc} plazaNick={plazaNick} size={32} delay={120} />
                    </span>
                  </div>
                  <div className="xf-row-copy">
                    <h3>
                      {otherSkin?.name ?? nameOf(otherId)}
                      <span> · 你演{mineSkin?.name ?? nameOf(mineId)}</span>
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
      </StoreGate>
    </AppPane>
  );
}

function RoomScreen({ roomId }: { roomId: string }) {
  const navigate = useNavigate();
  const rooms = useStoreList<PlayRoom>("xifang_rooms");
  const skins = useStoreList<Skin>("kernel_skins");
  const profiles = useStoreList<MeProfile>("me_profile");
  const [room, setRoom] = useState<PlayRoom | null>(null);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [olderBusy, setOlderBusy] = useState(false);
  const olderLock = useRef(false);
  const skipScroll = useRef(false);
  const [draft, setDraft] = useState("");
  const [ooc, setOoc] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [promoting, setPromoting] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");
  const [dialog, setDialog] = useState<ModalSpec | null>(null);
  const [chatPrefs] = useState(readChatPreferences);
  const [typingPrefs] = useState(readTypingStyles);
  const [generating, setGenerating] = useState(false);
  const generation = useRef<AbortController | null>(null);
  useEffect(() => () => { generation.current?.abort(); }, [roomId]);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [quote, setQuote] = useState<PlayQuote | null>(null);
  const [openActsId, setOpenActsId] = useState<string | null>(null);
  const [sceneOpen, setSceneOpen] = useState(false);
  const [sceneTitle, setSceneTitle] = useState("");
  const [sceneNote, setSceneNote] = useState("");
  const [sceneBusy, setSceneBusy] = useState(false);
  const [expandedScene, setExpandedScene] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const names = useMemo(() => new Map(skins.rows.map((skin) => [skin.id, skin.name])), [skins.rows]);
  const plazaSrc = profiles.rows[0]?.plazaAvatar?.trim() || undefined;
  const plazaNick = profiles.rows[0]?.nick;

  async function reloadMessages() {
    const page = await messagesForRoom(roomId);
    setMessages(page);
    setHasOlder(page.length === 60);
  }

  useEffect(() => {
    let alive = true;
    let request = 0;
    const refresh = () => {
      const sequence = ++request;
      void messagesForRoom(roomId).then(page => {
        if (!alive || sequence !== request) return;
        setMessages(previous => {
          const first = page[0];
          const older = first ? previous.filter(m => m.createdAt < first.createdAt ||
            (m.createdAt === first.createdAt && m.id < first.id)) : [];
          return [...older, ...page];
        });
        setHasOlder(page.length === 60);
      }).catch(() => {});
    };
    const unsubscribe = db.subscribe("xifang_messages", refresh);
    return () => { alive = false; unsubscribe(); };
  }, [roomId]);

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
      const latest = found.scenes?.at(-1)?.id ?? null;
      setExpandedScene((cur) => cur ?? latest);
      await reloadMessages();
    })();
    return () => {
      alive = false;
    };
  }, [roomId, rooms.rows]);

  useEffect(() => {
    if (!room || room.status !== "open") return;
    const mine = userSkinForRoom(room);
    const other = room.leftSkinId === mine ? room.rightSkinId : room.leftSkinId;
    kernel.bus.publish("xifang", { type: "xifang.room.viewed", source: "xifang", payload: { roomId: room.id, skinId: other } });
  }, [room?.id]);

  useEffect(() => {
    if (skipScroll.current) { skipScroll.current = false; return; }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    endRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "end" });
  }, [messages, generating, room?.scenes]);

  useEffect(() => {
    if (!error) return;
    const id = window.setTimeout(() => setError(null), 5000);
    return () => window.clearTimeout(id);
  }, [error]);

  useEffect(() => {
    setOpenActsId(null);
    setSceneOpen(false);
    setExpandedScene(null);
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
    if (!room || busy || saveBusy || room.status !== "open") return;
    const text = draft.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      await persistUserLine(room, ooc ? formatPlayMessage(text, "out-of-character") : text, quote ?? undefined);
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
    if (!room || generating || saveBusy || room.status !== "open") return;
    setGenerating(true);
    setError(null);
    try {
      const controller = new AbortController();
      generation.current = controller;
      await requestReply(room, undefined, controller.signal);
      await reloadMessages();
    } catch (err) {
      fail(err);
      await reloadMessages();
    } finally {
      generation.current = null;
      setGenerating(false);
    }
  }

  async function onSaveRoom(close: boolean, fromDialog = false) {
    if (!room || saveBusy || busy || generating) {
      if (fromDialog) throw new Error("这一场正在处理，请稍后重试。");
      return;
    }
    setSaveBusy(true); setSaveStatus("");
    try {
      const save = await saveRoom(room, close);
      if (close) { setRoom({ ...room, status: "archived" }); rooms.reload(); }
      setSaveStatus(save?.pending ? "已保存，剩余记忆待整理，可再次存档重试" : close ? "这一场已结束" : save ? "已存档" : "暂无内容可存档");
    } catch (err) { if (fromDialog) throw err; fail(err); }
    finally { setSaveBusy(false); }
  }

  function requestSave(close: boolean) {
    const key = close ? "pastpoint.explained.close" : "pastpoint.explained.save";
    let explained = false;
    try { explained = localStorage.getItem(key) === "1"; } catch { /* explain when storage is unavailable */ }
    if (explained) { void onSaveRoom(close); return; }
    setDialog({
      icon: close ? "lock" : "file",
      title: close ? "结戏会发生什么？" : "存档会发生什么？",
      summary: close
        ? "结戏会整理剩余记忆、保存戏文并关闭这一场。结束后仍可查看和整理存档，不能继续发送。"
        : "存档会收藏当前戏文，并尝试整理记忆。这一场仍可继续，之后可以再次存档。",
      confirmLabel: close ? "确认结戏" : "确认存档",
      onConfirm: async () => {
        await onSaveRoom(close, true);
        try { localStorage.setItem(key, "1"); } catch { /* optional preference */ }
      },
    });
  }

  function requestDeleteRoom() {
    if (!room || busy || saveBusy || generating) return;
    setDialog({
      icon: "lock", title: "删除这一场窗口？",
      summary: "窗口和其中的消息将永久删除。已存档的戏文、戏录和已整理的记忆仍会保留。",
      confirmLabel: "删除窗口",
      onConfirm: async () => { await deleteRoom(room); navigate("/xifang"); },
    });
  }

  async function promote() {
    if (!room || room.stage !== "try" || room.status !== "open" || promoting) return;
    setPromoting(true);
    try {
      const next = { ...room, stage: "formal" as const };
      await kernel.bus.publishCommitted("xifang", {
        type: "xifang.room.promoted", source: "xifang", payload: { roomId: room.id, fromPostId: room.fromPostId },
      }, entry => db.atomic("kernel", [{ store: "xifang_rooms", put: next }, journalOperation(entry)],
        undefined, { store: "xifang_rooms", id: room.id, value: room }));
      setRoom(next);
      rooms.reload();
    } catch (err) {
      fail(err);
      rooms.reload();
    } finally { setPromoting(false); }
  }

  async function onCreateScene() {
    if (!room || sceneBusy) return;
    const title = sceneTitle.trim();
    const note = sceneNote.trim();
    if (!title) return;
    setSceneBusy(true);
    try {
      const next = await appendScene(room, title, note);
      setRoom(next);
      setExpandedScene(next.scenes?.at(-1)?.id ?? null);
      setSceneTitle("");
      setSceneNote("");
      setSceneOpen(false);
      rooms.reload();
    } catch (err) {
      fail(err);
    } finally {
      setSceneBusy(false);
    }
  }

  const storeStatus = combineStoreStatus(rooms.status, skins.status, profiles.status);

  if (storeStatus !== "ready") {
    return (
      <AppPane appId="xifang" tone="chat">
        <StoreGate
          status={storeStatus}
          onRetry={() => {
            rooms.reload();
            skins.reload();
            profiles.reload();
          }}
        >
          {null}
        </StoreGate>
      </AppPane>
    );
  }

  if (!room && !missing) {
    return (
      <AppPane appId="xifang" tone="chat">
        <StoreGate status="loading" onRetry={() => {}} />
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

  const mineId = userSkinForRoom(room);
  const otherId = room.leftSkinId === mineId ? room.rightSkinId : room.leftSkinId;
  const mineSkin = skins.rows.find((skin) => skin.id === mineId)
    ?? [room.skinSnapshots?.left, room.skinSnapshots?.right].find(skin => skin?.id === mineId);
  const otherSkin = skins.rows.find((skin) => skin.id === otherId)
    ?? [room.skinSnapshots?.left, room.skinSnapshots?.right].find(skin => skin?.id === otherId);
  const mineName = mineSkin?.name ?? names.get(mineId) ?? "末班乘客";
  const otherName = otherSkin?.name ?? names.get(otherId) ?? "皮";

  const scenes = room.scenes ?? [];
  const stream = mergeStream(scenes, messages);

  return (
    <AppPane appId="xifang" tone="chat">
      <div className="xf-mist" aria-hidden="true">
        <i className="xf-mist-orb xf-mist-tr" />
        <i className="xf-mist-orb xf-mist-bl" />
      </div>
      <div className={"chat xf-chat" + (chatPrefs.compact ? " is-compact" : "")}>
        <header className="xf-head">
          <Link className="xf-back" to="/xifang" aria-label="回到对戏">
            <ChevronLeft size={18} strokeWidth={2} />
          </Link>
          <div className="xf-head-right">
            {room.status === "archived" ? <button type="button" className="xf-action" disabled={saveBusy} title="整理存档" aria-label="整理存档" onClick={() => requestSave(false)}><ArchiveAction /></button> : null}
            {room.status === "open" ? <>
              <button type="button" className="xf-action" disabled={saveBusy} title="存档" aria-label="存档" onClick={() => requestSave(false)}><ArchiveAction /></button>
              <button type="button" className="xf-action" disabled={saveBusy} title="结戏" aria-label="结戏" onClick={() => requestSave(true)}><EndAction /></button>
            </> : null}
            <button type="button" className="xf-action" title="删除窗口" aria-label="删除窗口" disabled={busy || saveBusy || generating} onClick={requestDeleteRoom}><Trash2 size={17} /></button>
            <button type="button" className="xf-action" title="聊天设置" aria-label="聊天设置" onClick={() => navigate("/xifang/" + encodeURIComponent(room.id) + "/settings")}><Settings size={17} /></button>            {room.status === "open" && room.stage === "try" ? (
              <button type="button" className="xf-formal" disabled={promoting || saveBusy} onClick={() => void promote()}>
                {promoting ? "正在开场…" : "开正式场"}
              </button>
            ) : null}
            <button
              type="button"
              className="xf-icon-btn"
              aria-label="开启新的一幕"
              title="开启新的一幕"
              disabled={room.status !== "open" || saveBusy}
              onClick={() => setSceneOpen(true)}
            >
              <Plus size={17} strokeWidth={2} />
            </button>
          </div>
        </header>
        <div className="xf-story" aria-live="polite">
          {hasOlder && messages[0] ? <button type="button" disabled={olderBusy} onClick={() => {
            if (olderLock.current) return;
            olderLock.current = true; setOlderBusy(true);
            void roomMessagePage(roomId, 40, messages[0]).then(page => {
              skipScroll.current = true;
              setMessages(old => {
                const ids = new Set(old.map(m => m.id));
                return [...page.reverse().filter(m => !ids.has(m.id)), ...old];
              });
              setHasOlder(page.length === 40);
            }).catch(fail).finally(() => { olderLock.current = false; setOlderBusy(false); });
          }}>加载更早的戏文</button> : null}
          {stream.map((item) => {
            if (item.kind === "scene") {
              const open = expandedScene === item.scene.id;
              return (
                <div
                  key={item.scene.id}
                  className={open ? "xf-scene is-open" : "xf-scene"}
                >
                  <button
                    type="button"
                    className="xf-scene-pill"
                    onClick={() => setExpandedScene(open ? null : item.scene.id)}
                  >
                    <span className="xf-scene-badge">第{item.index + 1}幕</span>
                    <span className="xf-scene-title">{item.scene.title}</span>
                    <span className="xf-scene-chev" aria-hidden="true">
                      <ChevronDown size={13} strokeWidth={2.2} />
                    </span>
                  </button>
                  <div className="xf-scene-acc">
                    <div className="xf-scene-acc-inner">
                      <div className="xf-scene-card">
                        <p className="xf-scene-eye">
                          {room.stage === "try" ? "这一场 · 试戏" : "这一场 · 正式场"}
                        </p>
                        <h3>{item.scene.title}</h3>
                        {item.scene.note ? <p>{item.scene.note}</p> : <p>还没有写下地点、时间或气氛。</p>}
                        <div className="xf-scene-foot">
                          <div className="xf-scene-cast">
                            <span className="xf-cast">
                              <PlayFace skin={otherSkin} plazaSrc={plazaSrc} plazaNick={plazaNick} size={18} />
                              {otherName}
                            </span>
                            <span className="xf-cast">
                              <PlayFace skin={mineSkin} plazaSrc={plazaSrc} plazaNick={plazaNick} size={18} />
                              {mineName}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="xf-next"
                            disabled={room.status !== "open" || saveBusy}
              onClick={() => setSceneOpen(true)}
                          >
                            开启下一幕
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            const msg = item.msg;
            const mine =
              msg.layer === "out-of-character"
                ? msg.writerId === SEED_IDS.humanWriter
                : msg.skinId === mineId;
            const otherPlay = msg.layer === "in-character" && !mine;
            const oocLine = msg.layer === "out-of-character";
            const speakerSkin = mine ? mineSkin : otherSkin;
            const speakerName = mine ? mineName : otherName;
            return (
              <div
                key={msg.id}
                className={`m ${oocLine ? "ooc" : ""} ${mine ? "me" : ""}${openActsId === msg.id ? " is-open" : ""}`.trim()}
              >
                {oocLine || !chatPrefs.avatars ? null : (
                  <span className="xf-msg-avatar" aria-hidden="true">
                    <PlayFace skin={speakerSkin} plazaSrc={plazaSrc} plazaNick={plazaNick} size={34} delay={0} />
                  </span>
                )}
                <div className="xf-msg-stack">
                  {oocLine ? (
                    <div
                      className="bubble xf-ooc-bubble"
                      onClick={() => setOpenActsId((cur) => (cur === msg.id ? null : msg.id))}
                    >
                      {msg.body}
                    </div>
                  ) : (
                    <>
                      {chatPrefs.speakers ? <div className="xf-speaker">{speakerName}</div> : null}
                      <div
                        className="bubble xf-letter"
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
                    </>
                  )}
                  {room.status === "open" ? <div className="trial-msg-acts">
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
                    {otherPlay && messages.at(-1)?.id === msg.id ? (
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
                        setDialog({
                          icon: "lock", title: "删除这条消息？",
                          summary: "这条消息会从窗口移除，相关整理记忆将失效。",
                          confirmLabel: "删除消息",
                          onConfirm: async () => { await removeRoomMessage(room, msg.id); await reloadMessages(); },
                        });
                      }}
                    >
                      <Trash2 size={14} strokeWidth={1.8} />
                    </button>
                  </div> : null}
                </div>
              </div>
            );
          })}
          {generating ? (
            <div className="m xf-writing">
              <span className="xf-msg-avatar" aria-hidden="true">
                <PlayFace skin={otherSkin} plazaSrc={plazaSrc} plazaNick={plazaNick} size={34} />
              </span>
              <div className="xf-msg-stack">
                <div className="xf-speaker">{otherName}</div>
                <div className="xf-writing-ind" role="status">
                  <span>{otherName}正在落笔</span>
                  <TypingIndicator style={[...typingStyles, ...typingPrefs.custom].find(s => s.id === typingPrefs.selected) ?? typingStyles[0]} />
                </div>
              </div>
            </div>
          ) : null}
          <div ref={endRef} />
        </div>
      </div>
      {saveStatus ? <p className="xf-save-status" role="status">{saveStatus}</p> : null}
      {room.status === "open" ? <form
        className={ooc ? "compose xf-compose is-ooc" : "compose xf-compose"}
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
        <div className="xf-capsule">
          <input
            type="text"
            className="xf-input"
            value={draft}
            placeholder={ooc ? "写给对方写作者，不进戏" : `以${mineName}说话`}
            aria-label={ooc ? "皮下商量" : "戏文"}
            autoComplete="off"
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
            className="trial-ico pri xf-send"
            aria-label="只发送这句话"
            disabled={busy || saveBusy || !draft.trim()}
          >
            <Send size={16} strokeWidth={1.9} />
          </button>
          {generating && generation.current ? <button type="button" onClick={() => generation.current?.abort()}>取消生成</button> : null}
          <button
            type="button"
            className="trial-ico pri xf-spark"
            aria-label={ooc ? "请对方皮下回应" : "请对方回复"}
            disabled={generating || saveBusy}
            onClick={() => void onSpark()}
          >
            <Sparkles size={16} strokeWidth={1.9} />
          </button>
        </div>
      </form> : <p>这一场已结束</p>}
      {dialog ? <Modal spec={dialog} onClose={() => setDialog(null)} /> : null}
      {sceneOpen ? (
        <FramePortal>
          <div
            className="scrim"
            onClick={(event) => {
              if (event.target === event.currentTarget && !sceneBusy) setSceneOpen(false);
            }}
          >
            <div className="dlg xf-scene-dialog" role="dialog" aria-modal="true" aria-labelledby="xf-scene-dlg">
              <div className="dlg-body">
                <h3 id="xf-scene-dlg">开启新的一幕</h3>
                <p>写下这一幕的标题，以及地点、时间、气氛。</p>
                <div className="dlg-fields">
                  <label>
                    标题
                    <input
                      value={sceneTitle}
                      onChange={(event) => setSceneTitle(event.target.value)}
                      placeholder="例如：初见 / 并不急着熟"
                    />
                  </label>
                  <label>
                    具体信息
                    <textarea
                      rows={4}
                      value={sceneNote}
                      onChange={(event) => setSceneNote(event.target.value)}
                      placeholder="地点、时间、气氛…"
                    />
                  </label>
                </div>
                <div className="r">
                  <button type="button" className="pill" disabled={sceneBusy} onClick={() => setSceneOpen(false)}>
                    取消
                  </button>
                  <button
                    type="button"
                    className="pill pri"
                    disabled={sceneBusy || !sceneTitle.trim()}
                    onClick={() => void onCreateScene()}
                  >
                    开这一幕
                  </button>
                </div>
              </div>
              {sceneBusy ? (
                <div className="xf-busy" aria-live="polite">
                  正在开这一幕…
                </div>
              ) : null}
            </div>
          </div>
        </FramePortal>
      ) : null}
    </AppPane>
  );
}

function ArchiveAction() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="5" rx="1.5" /><path d="M5 9v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M9 13h6" />
  </svg>;
}
function EndAction() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 21V4m0 1c5-4 9 4 15 0v11c-6 4-10-4-15 0" />
  </svg>;
}

function PlayFace({
  skin,
  plazaSrc,
  plazaNick,
  size,
  delay = 0,
}: {
  skin?: Skin;
  plazaSrc?: string;
  plazaNick?: string;
  size: number;
  delay?: number;
}) {
  const human = !skin || skin.id === SEED_IDS.humanSkin || skin.writerId === SEED_IDS.humanWriter;
  const src = human ? plazaSrc || skin?.avatar : skin?.avatar;
  return (
    <Face
      writerId={skin?.writerId ?? SEED_IDS.humanWriter}
      src={src}
      name={human ? plazaNick || skin?.name : skin?.name}
      size={size}
      delay={delay}
    />
  );
}

function mergeStream(scenes: PlayScene[], messages: RoomMessage[]) {
  const items: Array<
    | { kind: "scene"; scene: PlayScene; index: number; t: string }
    | { kind: "msg"; msg: RoomMessage; t: string }
  > = [
    ...scenes.map((scene, index) => ({ kind: "scene" as const, scene, index, t: scene.createdAt })),
    ...messages.map((msg) => ({ kind: "msg" as const, msg, t: msg.createdAt })),
  ];
  items.sort((a, b) => a.t.localeCompare(b.t) || (a.kind === "scene" ? -1 : 1));
  return items;
}

function clip(text: string) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > 42 ? `${flat.slice(0, 42)}…` : flat;
}

export default XifangPage;
