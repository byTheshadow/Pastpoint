import { RoomAvatarEditor } from "./RoomAvatarEditor";
import { RoomProfileCard } from "./RoomProfileCard";
import { DeleteRoomControl } from "./DeleteRoomControl";
import { useLayoutEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AppPane } from "@apps/_shared/AppPane";
import { combineStoreStatus, StoreGate, useStoreList } from "@apps/_shared/useStore";
import { SkinDialog } from "@apps/me/MePage";
import type { PlayRoom, Skin } from "@kernel/models";
import { SEED_IDS } from "@kernel/seed";
import { skinBackground, skinHistory, skinExtra } from "@kernel/skin";
import { ChevronLeft } from "../../ui/icons";
import { readChatPreferences, saveChatPreferences, type ChatPreferences } from "./chatPreferences";
import "./chat-settings.css";
import { TypingStyleSettings } from "./typingStyles";

type Panel = "settings" | "mine" | "other";

export default function ChatSettingsPage() {
  const { roomId = "" } = useParams();
  const pageRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const scroller = pageRef.current?.closest<HTMLElement>(".app-body");
    if (scroller) { scroller.scrollLeft = 0; scroller.scrollTop = 0; }
    const documentScroller = document.scrollingElement;
    if (documentScroller) documentScroller.scrollLeft = 0;
  }, [roomId]);
  const rooms = useStoreList<PlayRoom>("xifang_rooms");
  const skins = useStoreList<Skin>("kernel_skins");
  const [panel, setPanel] = useState<Panel>("settings");
  const [editing, setEditing] = useState(false);
  const [prefs, setPrefs] = useState(readChatPreferences);
  const room = rooms.rows.find(row => row.id === roomId);
  const myId = room?.userSkinId ?? SEED_IDS.humanSkin;
  const otherId = room ? (room.leftSkinId === myId ? room.rightSkinId : room.leftSkinId) : "";
  const snapshots = [room?.skinSnapshots?.left, room?.skinSnapshots?.right];
  const mine = snapshots.find(s => s?.id === myId) ?? skins.rows.find(s => s.id === myId);
  const other = snapshots.find(s => s?.id === otherId) ?? skins.rows.find(s => s.id === otherId);
  const editable = skins.rows.find(s => s.id === myId && s.writerId === SEED_IDS.humanWriter);
  const current = panel === "mine" ? mine : other;
  const fields = current ? [
    ["背景", skinBackground(current)], ["经历", skinHistory(current)], ["补充", skinExtra(current)],
  ] : [];
  const switches: [keyof ChatPreferences, string, string][] = [
    ["avatars", "显示消息头像", "在戏文旁显示角色头像"],
    ["speakers", "显示角色名字", "在戏文上方标明说话角色"],
    ["compact", "紧凑排版", "缩小消息之间的间距"],
  ];
  const status = combineStoreStatus(rooms.status, skins.status);
  return <AppPane appId="xifang">
    <div ref={pageRef} className="xf-settings-page">
      <Link className="xf-settings-back" to={room ? "/xifang/" + encodeURIComponent(room.id) : "/xifang"}>
        <ChevronLeft size={16} /> {room ? "返回本场" : "返回对戏列表"}
      </Link>
      <header><small>对戏 / 本场</small><h1>聊天设置</h1><p>{room?.relation || "本场的角色与显示偏好"}</p></header>
      <StoreGate status={status} onRetry={() => { rooms.reload(); skins.reload(); }}>
        {!room ? <p role="status">找不到这一场。</p> : <section className="xf-settings-panel">
          {panel === "settings" ? <>
            <section className="xf-settings-group"><h2>角色设定</h2>
            <div className="xf-profile-cards">
              <RoomProfileCard compact skin={other} side="char" avatar={room.displayAvatars?.char ?? other?.avatar} onClick={() => setPanel("other")} />
              <RoomProfileCard compact skin={mine} side="user" avatar={room.displayAvatars?.user ?? mine?.avatar} onClick={() => setPanel("mine")} />
            </div>
            </section><section className="xf-settings-group"><h2>显示偏好</h2>
            <div className="xf-settings-switches">{switches.map(([key, title, desc]) =>
              <div key={key}><span><strong>{title}</strong><small>{desc}</small></span>
                <button type="button" role="switch" aria-label={title} aria-checked={prefs[key]}
                  className={"xf-setting-switch" + (prefs[key] ? " is-on" : "")}
                  onClick={() => { const next = { ...prefs, [key]: !prefs[key] }; setPrefs(next); saveChatPreferences(next); }}><i /></button>
              </div>)}</div>
            </section><section className="xf-settings-group"><TypingStyleSettings /></section>
            <details className="xf-settings-help">
              <summary>存档、结戏与删除的区别</summary>
              <p>存档会收藏当前戏文并尝试整理记忆，窗口仍可继续。结戏会保存并关闭这一场，之后可以查看和整理，不能继续发送。删除窗口会移除窗口和消息，已存档的戏文及整理好的记忆仍保留。</p>
            </details>
            <details className="xf-settings-help xf-settings-danger"><summary>删除窗口</summary><DeleteRoomControl room={room} /></details>
          </> : <>
            <button type="button" className="xf-settings-return" onClick={() => setPanel("settings")}>← 返回聊天设置</button>
            <div className="xf-profile-detail-head">
              <RoomProfileCard skin={current} side={panel === "mine" ? "user" : "char"}
                avatar={panel === "mine" ? room.displayAvatars?.user ?? current?.avatar : room.displayAvatars?.char ?? current?.avatar} />
            </div>
            <RoomAvatarEditor key={panel} room={room} side={panel === "mine" ? "user" : "char"} onSaved={rooms.reload} />
            {fields.map(([label, value]) => <div className="xf-profile-field" key={label}><strong>{label}</strong><p>{value || "尚未填写"}</p></div>)}
            {panel === "mine" ? <div className="xf-settings-edit">
              <p>这里展示开场时的人设快照。编辑可复用的人设后，新建窗口会使用更新后的内容。</p>
              <button type="button" disabled={!editable} onClick={() => setEditing(true)}>编辑我的可复用人设</button>
              {!editable ? <small>原人设已移除，当前窗口仍可查看快照。</small> : null}
            </div> : <p className="xf-settings-note">此处显示对方在本场开场时的人设。</p>}
          </>}
        </section>}
      </StoreGate>
      {editing && editable ? <SkinDialog skin={editable} onClose={() => setEditing(false)}
        onSaved={() => { skins.reload(); setEditing(false); }} /> : null}
    </div>
  </AppPane>;
}
