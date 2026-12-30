import { PlayComposerEditor, type PlayComposerHandle } from "./PlayComposerEditor";
import { PhonePanel } from "./PhonePanel";
import { RoomMenu } from "./RoomMenu";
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
  sendPhoneShare,
  operateOfferedPhone,
  userSkinForRoom,
  saveRoom,
  removeRoomMessage,
  markImportantMessage,
  messagesForRoom,
  persistUserLine,
  requestReply,
  rerollLastInCharacter,
  type PlayQuote,
} from "./play";
import { SEED_IDS } from "@kernel/seed";
import { ChevronDown, ChevronLeft, Quote, RotateCcw, Send, Sparkles, Trash2, X } from "../../ui/icons";
import { Face } from "../../ui/Face";
import { FramePortal } from "../../ui/FramePortal";
import { Modal, type ModalSpec } from "../../ui/Modal";

import { formatPlayMessage, playParts } from "./messageFormat";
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
                      <PlayFace room={room} skin={otherSkin} plazaSrc={plazaSrc} plazaNick={plazaNick} size={40} delay={40} />
                    </span>
                    <span className="xf-list-av is-sm">
                      <PlayFace room={room} skin={mineSkin} plazaSrc={plazaSrc} plazaNick={plazaNick} size={32} delay={120} />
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
  const draftRef = useRef<PlayComposerHandle>(null);
  const [editorVersion, setEditorVersion] = useState(0);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [phoneShare, setPhoneShare] = useState<RoomMessage["phoneShare"]>();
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
    if (!ooc && playParts(text).some(p => p.type === "sms" && !p.text.trim())) { setError("请填写短信内容，或移除空卡片。"); return; }
    setBusy(true);
    setError(null);
    try {
      await persistUserLine(room, ooc ? formatPlayMessage(text, "out-of-character") : text, quote ?? undefined);
      setDraft("");
      setEditorVersion(n => n + 1);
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
          <RoomMenu open={room.status === "open"} busy={busy || saveBusy || generating}
            canPromote={room.status === "open" && room.stage === "try"} promoting={promoting}
            onSave={requestSave} onPhone={() => { setPhoneShare(undefined); setPhoneOpen(true); }}
            onSettings={() => navigate("/xifang/" + encodeURIComponent(room.id) + "/settings")}
            onScene={() => setSceneOpen(true)} onPromote={() => void promote()} />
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
                              <PlayFace room={room} skin={otherSkin} plazaSrc={plazaSrc} plazaNick={plazaNick} size={18} />
                              {otherName}
                            </span>
                            <span className="xf-cast">
                              <PlayFace room={room} skin={mineSkin} plazaSrc={plazaSrc} plazaNick={plazaNick} size={18} />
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
                    <PlayFace room={room} skin={speakerSkin} plazaSrc={plazaSrc} plazaNick={plazaNick} size={34} delay={0} />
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
                        {msg.phoneShare ? <button type="button" className="phone-message-card" onClick={e => {
                          e.stopPropagation(); setPhoneShare(msg.phoneShare); setPhoneOpen(true);
                        }}><svg viewBox="0 0 36 44" width="30" height="37" fill="none" aria-hidden="true"><rect x="6" y="2" width="24" height="40" rx="6" stroke="currentColor" strokeWidth="2"/><path d="M13 6h10M15 37h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/><path d="M11 13h14v17H11z" fill="currentColor" opacity=".12"/><path d="M14 18h8m-8 5h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg><span><strong>{msg.phoneShare.pageId ? "展示的手机页面" : "递出的手机"}</strong><small>{msg.phoneShare.pageId ? "打开页面" : "打开手机"}</small></span></button> :
                          (msg.parts ?? playParts(msg.body)).map((part, index) => part.type === "sms" ?
                            <span key={index} className="phone-sms"><small>短信 · {speakerName} 发给 {mine ? otherName : mineName}</small><span>{part.text}</span></span> :
                            <span key={index}>{part.text}</span> )}
                      </div>
                    </>
                  )}
                  {msg.phoneUpdates?.map((update, index) => <span key={index} className="phone-update-notice">对方{update.action === "add" ? "新增了" : "修改了"}{update.app === "messages" ? "短信" : update.app === "notes" ? "备忘录" : "照片"}内容</span>)}
                  {msg.important ? <span className="xf-important-label">重要节点</span> : null}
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
                    {otherPlay && !msg.phoneUpdates?.length && messages.at(-1)?.id === msg.id ? (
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
                    {!oocLine && !msg.important ? <button type="button" className="trial-ico" aria-label="标记重要节点" title="标记重要节点" disabled={busy || generating} onClick={() => {
                      void markImportantMessage(room, msg).then(() => { setOpenActsId(null); return reloadMessages(); }).catch(fail);
                    }}>★</button> : null}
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
                <PlayFace room={room} skin={otherSkin} plazaSrc={plazaSrc} plazaNick={plazaNick} size={34} />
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
          <div className="xf-compose-caption" aria-hidden="true"><i />{ooc ? "写作者交流" : "戏文"}</div>
          <PlayComposerEditor key={editorVersion} editorRef={draftRef} mine={mineName} other={otherName}
            ooc={ooc} onChange={setDraft} />
          <button
            type="button"
            className={ooc ? "xf-ooc on" : "xf-ooc"}
            aria-pressed={ooc} aria-label="皮下交流" title="皮下交流"
            disabled={playParts(draft).some(p => p.type === "sms")}
            onClick={() => setOoc(value => !value)}
          >
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/></svg>
          </button>
          <button type="button" className="xf-ooc" disabled={ooc} aria-label="插入短信" title="在光标处插入短信片段"
            onMouseDown={event => event.preventDefault()}
            onClick={() => draftRef.current?.insertSms()}><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="13" rx="3"/><path d="m5 8 7 5 7-5"/></svg></button>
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
      {phoneOpen && mineSkin && otherSkin ? <PhonePanel room={room} messages={messages} mine={mineSkin} other={otherSkin}
        initialShare={phoneShare} onClose={() => setPhoneOpen(false)}
        onRequestUnlock={async () => {
          if (busy || generating || saveBusy) throw new Error("这一场正在处理，请稍后重试。");
          setGenerating(true);
          try { await requestReply(room, undefined, undefined, true); }
          finally { try { await reloadMessages(); } finally { setGenerating(false); } }
        }}
        onOperate={async () => { if (busy || generating || saveBusy) throw new Error("这一场正在处理，请稍后重试。"); setGenerating(true); try { await operateOfferedPhone(room); } finally { try { await reloadMessages(); } finally { setGenerating(false); } } }}
        onShare={async (owner, pageId) => { await sendPhoneShare(room, owner, pageId); await reloadMessages(); }} /> : null}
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

function PlayFace({
  room,
  skin,
  plazaSrc,
  plazaNick,
  size,
  delay = 0,
}: {
  room?: PlayRoom;
  skin?: Skin;
  plazaSrc?: string;
  plazaNick?: string;
  size: number;
  delay?: number;
}) {
  const human = !skin || skin.id === SEED_IDS.humanSkin || skin.writerId === SEED_IDS.humanWriter;
  const override = room?.displayAvatars?.[skin?.id === (room ? userSkinForRoom(room) : undefined) ? "user" : "char"];
  const src = override || (human ? plazaSrc || skin?.avatar : skin?.avatar);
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
