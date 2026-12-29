import { useEffect, useState } from "react";
import { roomMessagePage, latestOtherRoomMessage } from "@kernel/roomMessages";
import { db } from "@kernel/storage";
import type { RoomMessage } from "@kernel/models";

/** Read bounded previews for the requested rooms only. */
export function useRoomPreviews(roomIds: string[], limit = 2, otherOnly = false) {
  const key = JSON.stringify([...new Set(roomIds)].sort());
  const [rows, setRows] = useState<RoomMessage[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [tick, setTick] = useState(0);
  useEffect(() => db.subscribe("xifang_messages", () => setTick(n => n + 1)), []);
  useEffect(() => {
    let alive = true;
    if (!rows.length) setStatus("loading");
    const ids = JSON.parse(key) as string[];
    void Promise.all(ids.map(id => otherOnly ? latestOtherRoomMessage(id, limit) : roomMessagePage(id, limit))).then(pages => {
      if (alive) { setRows(pages.flat()); setStatus("ready"); }
    }).catch(() => { if (alive) { setRows([]); setStatus("error"); } });
    return () => { alive = false; };
  }, [key, limit, tick, otherOnly]);
  return { rows, status, reload: () => setTick(n => n + 1) };
}
