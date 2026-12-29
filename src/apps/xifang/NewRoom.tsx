import { SelectControl } from "../../ui/SelectControl";
import { useState } from "react";
import type { Skin, PlayRoom } from "@kernel/models";
import { createId, type RoomId } from "@kernel/ids";
import { kernel } from "@kernel/context";
import { SEED_IDS } from "@kernel/seed";
import { xifangData } from "./data";
import { FramePortal } from "../../ui/FramePortal";
import { useNavigate } from "react-router-dom";
import "./room-dialogs.css";

export function NewRoom({ skins }: { skins: Skin[] }) {
  const navigate = useNavigate();
  const mine = skins.filter(s => s.writerId === SEED_IDS.humanWriter);
  const others = skins.filter(s => s.writerId !== SEED_IDS.humanWriter);
  const [open, setOpen] = useState(false);
  const [myId, setMyId] = useState("");
  const [otherId, setOtherId] = useState("");
  const [relation, setRelation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function create() {
    const human = mine.find(s => s.id === (myId || mine[0]?.id));
    const other = others.find(s => s.id === (otherId || others[0]?.id));
    if (!human || !other || busy) return;
    setBusy(true); setError("");
    try {
      const room: PlayRoom = {
        id: createId<RoomId>("rm"), kind: "play", stage: "formal", status: "open",
        leftSkinId: other.id, rightSkinId: human.id, userSkinId: human.id,
        skinSnapshots: { left: other, right: human }, relation: relation.trim(),
        fromPostId: null, createdAt: new Date().toISOString(),
      };
      await xifangData.putRoom(room);
      kernel.bus.publish("xifang", { type: "xifang.room.opened", source: "xifang",
        payload: { roomId: room.id, leftSkinId: other.id, rightSkinId: human.id } });
      setOpen(false); setRelation(""); navigate("/xifang/" + room.id);
    } catch { setError("开窗失败，请重试"); }
    finally { setBusy(false); }
  }
  return <>
    <button type="button" className="xf-new-room" onClick={() => { setError(""); setOpen(true); }}>新建对戏窗口</button>
    {open ? <FramePortal><div className="scrim xf-room-scrim" onClick={e => {
      if (e.target === e.currentTarget && !busy) setOpen(false);
    }}><div className="xf-room-dialog" role="dialog" aria-modal="true" aria-labelledby="xf-new-title">
      <p className="xf-dialog-eyebrow">PLAY · NEW ROOM</p>
      <h3 id="xf-new-title">新建对戏窗口</h3>
      <p className="xf-dialog-intro">选择双方皮设。开场时会保留皮设快照，之后修改皮设不会改变这一场。</p>
      <div className="xf-dialog-fields">
        <label>我的皮设<SelectControl value={myId || mine[0]?.id || ""} onChange={e => setMyId(e.target.value)}>
          {!mine.length && <option value="">暂无我的皮设</option>}
          {mine.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </SelectControl></label>
        <label>对方皮设<SelectControl value={otherId || others[0]?.id || ""} onChange={e => setOtherId(e.target.value)}>
          {!others.length && <option value="">暂无对方皮设</option>}
          {others.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </SelectControl></label>
        <label>本场关系或设定<input value={relation} onChange={e => setRelation(e.target.value)} placeholder="可选，写下这场的关系或设定" /></label>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="xf-dialog-actions">
        <button type="button" disabled={busy} onClick={() => setOpen(false)}>取消</button>
        <button type="button" className="pri" disabled={busy || !mine.length || !others.length} onClick={() => void create()}>开窗</button>
      </div>
    </div></div></FramePortal> : null}
  </>;
}
