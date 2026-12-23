import { useState } from "react";
import type { Skin, PlayRoom } from "@kernel/models";
import { createId, type RoomId } from "@kernel/ids";
import { kernel } from "@kernel/context";
import { SEED_IDS } from "@kernel/seed";
import { xifangData } from "./data";
import { FramePortal } from "../../ui/FramePortal";
import { useNavigate } from "react-router-dom";

export function NewRoom({ skins }: { skins: Skin[] }) {
  const navigate = useNavigate();
  const mine = skins.filter(s => s.writerId === SEED_IDS.humanWriter);
  const others = skins.filter(s => s.writerId !== SEED_IDS.humanWriter && s.mirror);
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
      setOpen(false); navigate("/xifang/" + room.id);
    } catch { setError("开窗失败，请重试"); }
    finally { setBusy(false); }
  }
  return <>
    <button type="button" onClick={() => setOpen(true)}>新建对戏窗口</button>
    {open ? <FramePortal><div className="mem-sheet" role="dialog" aria-label="新建对戏窗口">
      <h3>新建对戏窗口</h3>
      <label>我的皮设<select value={myId || mine[0]?.id || ""} onChange={e => setMyId(e.target.value)}>
        {mine.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select></label>
      <label>对方皮设<select value={otherId || others[0]?.id || ""} onChange={e => setOtherId(e.target.value)}>
        {others.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select></label>
      <input value={relation} onChange={e => setRelation(e.target.value)} placeholder="本场关系或设定" />
      {!others.length ? <p>还没有可用的对方皮设</p> : null}
      <button type="button" disabled={busy || !mine.length || !others.length} onClick={() => void create()}>开窗</button>
      <button type="button" disabled={busy} onClick={() => setOpen(false)}>取消</button>
      <p role="status">{error}</p>
    </div></FramePortal> : null}
  </>;
}