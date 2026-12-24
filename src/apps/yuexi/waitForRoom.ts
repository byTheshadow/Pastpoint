import { xifangData } from "@apps/xifang/data";
import type { PlayRoom } from "@kernel/models";

/** A committed application may outlive this short navigation wait. */
export function waitForRoom(postId: string, timeoutMs = 2000) {
  return new Promise<PlayRoom | null>((resolve, reject) => {
    const started = Date.now();
    const tick = async () => {
      try {
        const rooms = await xifangData.listRooms();
        const room = rooms.find(row => row.fromPostId === postId && row.status === "open");
        if (room || Date.now() - started >= timeoutMs) { resolve(room ?? null); return; }
        window.setTimeout(() => void tick(), 50);
      } catch (err) { reject(err); }
    };
    void tick();
  });
}
