import type { PlayRoom, Skin } from "./models";
import { db } from "./storage";

export type PhoneApp = "messages" | "notes" | "photos";
export type PhonePage = {
  id: string;
  app: PhoneApp;
  title: string;
  text: string;
  private: boolean;
};
export type RoomPhone = {
  id: string;
  roomId: string;
  ownerSkinId: string;
  pages: PhonePage[];
  /** Explicit device access. Page grants alone never unlock the device. */
  deviceViewers?: string[];
  grants: Array<{ viewerSkinId: string; pageIds: string[] }>;
  discoveries: Array<{ viewerSkinId: string; pageId: string; text: string; seenAt: string }>;
};
export const phoneId = (roomId: string, skinId: string) => "phone:" + JSON.stringify([roomId, skinId]);
export function roomParticipants(room: PlayRoom) { return [room.leftSkinId, room.rightSkinId]; }
export function canUnlockPhone(phone: RoomPhone | undefined, viewer: string) {
  return !!phone && (phone.ownerSkinId === viewer || (phone.deviceViewers ?? []).includes(viewer));
}
/** Device permission and page permission are independent. Locking revokes all access. */
export function setPhoneAccess(phone: RoomPhone, viewer: string, allowed: boolean): RoomPhone {
  if (viewer === phone.ownerSkinId) return phone;
  const deviceViewers = (phone.deviceViewers ?? []).filter(id => id !== viewer);
  return {
    ...phone,
    deviceViewers: allowed ? [...deviceViewers, viewer] : deviceViewers,
    grants: allowed ? phone.grants : phone.grants.filter(g => g.viewerSkinId !== viewer),
  };
}
export function canViewPhone(phone: RoomPhone, viewer: string, pageId: string) {
  return phone.pages.some(p => p.id === pageId) && (viewer === phone.ownerSkinId ||
    phone.grants.some(g => g.viewerSkinId === viewer && g.pageIds.includes(pageId)));
}
export function phoneKnowledge(phone: RoomPhone, viewer: string) {
  // Revoking access does not erase what a character already saw.
  return phone.discoveries.filter(d => d.viewerSkinId === viewer).map(d => d.text);
}
export async function loadPhone(room: PlayRoom, owner: string) {
  if (!roomParticipants(room).includes(owner as PlayRoom["leftSkinId"])) throw new Error("角色不属于这一场。");
  return db.get<RoomPhone>("xifang_phones", phoneId(room.id, owner));
}
export function newPhone(room: PlayRoom, skin: Skin): RoomPhone {
  if (!roomParticipants(room).includes(skin.id)) throw new Error("角色不属于这一场。");
  return { id: phoneId(room.id, skin.id), roomId: room.id, ownerSkinId: skin.id, pages: [], grants: [], discoveries: [] };
}
export async function savePhone(room: PlayRoom, next: RoomPhone, previous?: RoomPhone) {
  if (room.status !== "open" || next.roomId !== room.id ||
    !roomParticipants(room).includes(next.ownerSkinId as PlayRoom["leftSkinId"]) ||
    next.id !== phoneId(room.id, next.ownerSkinId)) throw new Error("手机归属无效或这一场已结束。");
  const current = await db.get<PlayRoom>("xifang_rooms", room.id);
  if (!current || current.status !== "open") throw new Error("这一场已结束。");
  if (JSON.stringify(current.scenes ?? []) !== JSON.stringify(room.scenes ?? [])) throw new Error("场次已切换，请重新打开手机。");
  await db.atomic("xifang", [{ store: "xifang_phones", put: next }], undefined,
    { store: "xifang_rooms", id: room.id, value: current }, { phoneSnapshot: { id: next.id, value: previous } });
}
export function viewPhonePage(phone: RoomPhone, viewer: string, pageId: string): RoomPhone {
  if (!canViewPhone(phone, viewer, pageId)) throw new Error("尚未获得查看权限。");
  const page = phone.pages.find(p => p.id === pageId)!;
  const text = page.title + "：" + page.text;
  if (phone.discoveries.some(d => d.viewerSkinId === viewer && d.pageId === pageId && d.text === text)) return phone;
  return { ...phone, discoveries: [...phone.discoveries, {
    viewerSkinId: viewer, pageId, text, seenAt: new Date().toISOString(),
  }] };
}
export async function knownPhoneFacts(room: PlayRoom, viewer: string) {
  if (!roomParticipants(room).includes(viewer as PlayRoom["leftSkinId"])) return [];
  const phones = await Promise.all(roomParticipants(room).map(id => loadPhone(room, id)));
  return phones.flatMap(p => p ? phoneKnowledge(p, viewer) : []);
}
