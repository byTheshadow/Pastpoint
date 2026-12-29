import { useState } from "react";
import { useNavigate } from "react-router-dom";
import type { PlayRoom } from "@kernel/models";
import { Modal, type ModalSpec } from "../../ui/Modal";
import { deleteRoom } from "./play";

export function DeleteRoomControl({ room }: { room: PlayRoom }) {
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<ModalSpec | null>(null);
  return <section className="xf-delete-control">
    <h2>窗口管理</h2>
    <p>删除窗口及消息后，已存档的戏文和记忆仍会保留。</p>
    <button type="button" onClick={() => setDialog({
      icon: "lock", title: "删除这一场窗口？",
      summary: "窗口和其中的消息将永久删除。已存档的戏文、戏录和已整理的记忆仍会保留。",
      confirmLabel: "删除窗口",
      onConfirm: async () => { await deleteRoom(room); navigate("/xifang"); },
    })}>删除窗口</button>
    {dialog ? <Modal spec={dialog} onClose={() => setDialog(null)} /> : null}
  </section>;
}
