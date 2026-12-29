import { useState } from "react";
import type { PlayRoom } from "@kernel/models";
import { photoToDataUrl } from "@kernel/image";
import { db } from "@kernel/storage";
import { xifangData } from "./data";
import "./room-profile.css";

export function RoomAvatarEditor({ room, side, onSaved }: {
  room: PlayRoom; side: "user" | "char"; onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(file?: File, reset = false) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const image = reset ? undefined : file ? await photoToDataUrl(file) : undefined;
      if (!reset && !image) return;
      const current = await xifangData.getRoom(room.id);
      if (!current) throw new Error("找不到这一场。");
      const displayAvatars = { ...current.displayAvatars };
      if (reset) delete displayAvatars[side]; else displayAvatars[side] = image;
      await db.atomic("xifang", [{ store: "xifang_rooms", put: { ...current, displayAvatars } }], undefined,
        { store: "xifang_rooms", id: current.id, value: current });
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : "头像保存失败，请重试。"); }
    finally { setBusy(false); }
  }
  return <div className="xf-room-avatar-edit">
    <label className="xf-room-upload">更换本场头像
      <input type="file" accept="image/*" disabled={busy} onChange={e => {
        const file = e.target.files?.[0]; e.target.value = ""; if (file) void save(file);
      }} />
    </label>
    {room.displayAvatars?.[side] ? <button type="button" disabled={busy} onClick={() => void save(undefined, true)}>恢复默认头像</button> : null}
    {error ? <p role="alert">{error}</p> : null}
    <small>仅影响这一场的显示，原人设头像保持不变。</small>
  </div>;
}
