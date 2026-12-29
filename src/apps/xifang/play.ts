import { canUnlockPhone, canViewPhone, loadPhone, newPhone, setPhoneAccess, phoneId } from "@kernel/phone";
import { journalOperation } from "@kernel/eventJournal";
import { scheduleRoomMemory } from "@kernel/memorySchedule";
import { withResourceLock } from "@kernel/resourceLock";
import { scopedNotes, readWriterMemories } from "@kernel/memoryAccess";
import { formatPlayMessage, parsePlayFormat, playParts } from "./messageFormat";
import { recordPromptUsage } from "@kernel/promptUsage";
import { lastPromptInspection } from "@kernel/promptAssembly";
import { loadMemorySettings } from "@kernel/memorySettings";
import { invalidateRoomMemories } from "@kernel/memoryConsolidation";
import { runRoomMemoryJob } from "@kernel/memoryJobs";
import { db } from "@kernel/storage";
import type { SaveId } from "@kernel/ids";
import type { RoomSave } from "@kernel/models";
import { loadGuidance } from "@kernel/guidance";
import { loadLlmConfig } from "@apps/settings/config";
import { readRoomMemories } from "@kernel/memoryAccess";
import { kernel } from "@kernel/context";
import { identity } from "@kernel/identity";
import { createId } from "@kernel/ids";
import type { MessageId, WriterId } from "@kernel/ids";
import { chatCompletions } from "@kernel/llm";
import type { PlayRoom, PlayScene, RoomMessage } from "@kernel/models";
import { buildPlayTurns, loadWorldbook } from "@kernel/prompt";
import { SEED_IDS } from "@kernel/seed";
import { roomMessagePage, xifangData } from "./data";

export function userSkinForRoom(room: PlayRoom) { return room.userSkinId ?? SEED_IDS.humanSkin; }

/** Keep an existing room usable after its reusable skin has been removed. */
export function skinForRoom(room: PlayRoom, skinId: string) {
  const snapshot = [room.skinSnapshots?.left, room.skinSnapshots?.right].find(skin => skin?.id === skinId);
  return snapshot ? Promise.resolve(snapshot) : identity.getSkin(skinId);
}

export type PlayQuote = { body: string; writerId: WriterId; name?: string };

async function putOpenRoomMessage(room: PlayRoom, message: RoomMessage) {
  const current = await xifangData.getRoom(room.id);
  if (!current || current.status !== "open") throw new Error("这一场已结束。");
  await db.atomic("xifang", [{ store: "xifang_messages", put: message }], undefined,
    { store: "xifang_rooms", id: room.id, value: current });
}

export async function messagesForRoom(roomId: string) {
  return (await roomMessagePage(roomId, 60)).reverse();
}

export async function sendPhoneShare(room: PlayRoom, owner: string, pageId?: string) {
  const mine = userSkinForRoom(room);
  const other = room.leftSkinId === mine ? room.rightSkinId : room.leftSkinId;
  if (owner !== mine && owner !== other) throw new Error("手机不属于这一场。");
  const phone = await loadPhone(room, owner);
  if (!phone || (pageId && !phone.pages.some(p => p.id === pageId))) throw new Error("找不到手机页面。");
  const viewer = owner === mine ? other : mine;
  if (pageId && !canViewPhone(phone, viewer, pageId)) {
    // The owner may explicitly share a page in the message below.
    if (owner !== mine) throw new Error("对方尚未同意展示这一页。");
  }
  if (!pageId && !canUnlockPhone(phone, viewer)) throw new Error("请先明确同意对方查看手机。");
  const next = owner === mine && pageId ? {
    ...phone,
    grants: [...phone.grants.filter(g => g.viewerSkinId !== other), {
      viewerSkinId: other,
      pageIds: [...new Set([...(phone.grants.find(g => g.viewerSkinId === other)?.pageIds ?? []), pageId])],
    }],
  } : phone;
  const current = await xifangData.getRoom(room.id);
  if (!current || current.status !== "open") throw new Error("这一场已结束。");
  const speaker = owner === mine ? SEED_IDS.humanWriter : (await skinForRoom(room, other))?.writerId;
  if (!speaker) throw new Error("找不到角色。");
  const message: RoomMessage = { id: createId<MessageId>("msg"), roomId: room.id, skinId: owner as PlayRoom["leftSkinId"],
    writerId: speaker, layer: "in-character", body: pageId ? "展示手机页面" : "递出手机",
    phoneShare: { ownerSkinId: owner, pageId }, createdAt: new Date().toISOString() };
  await db.atomic("xifang", [{ store: "xifang_phones", put: next }, { store: "xifang_messages", put: message }], undefined,
    { store: "xifang_phones", id: phone.id, value: phone });
}

export async function sendOutOfCharacter(room: PlayRoom, body: string, quote?: PlayQuote) {
  const text = parsePlayFormat(body).body;
  if (!text) return;
  const note: RoomMessage = {
    id: createId<MessageId>("msg"),
    roomId: room.id,
    skinId: null,
    writerId: SEED_IDS.humanWriter,
    layer: "out-of-character",
    body: text,
    createdAt: new Date().toISOString(),
    quote,
  };
  await putOpenRoomMessage(room, note);
}

function messageParts(body: string, room: PlayRoom, sender: PlayRoom["leftSkinId"]) {
  const parts = playParts(body);
  if (!parts.some(p => p.type === "sms")) return undefined;
  const recipient = room.leftSkinId === sender ? room.rightSkinId : room.leftSkinId;
  return parts.map(p => p.type === "sms" ? { ...p, type: "sms" as const, senderSkinId: sender, recipientSkinId: recipient } : { ...p, type: "text" as const });
}

export async function persistUserLine(room: PlayRoom, body: string, quote?: PlayQuote) {
  const formatted = parsePlayFormat(body);
  if (formatted.isOoc) return sendOutOfCharacter(room, formatted.body, quote);
  const text = formatted.body;
  if (!text) return;
  const userMsg: RoomMessage = {
    id: createId<MessageId>("msg"),
    roomId: room.id,
    skinId: userSkinForRoom(room),
    writerId: SEED_IDS.humanWriter,
    layer: "in-character",
    body: text,
    parts: messageParts(text, room, userSkinForRoom(room)),
    createdAt: new Date().toISOString(),
    quote,
  };
  await putOpenRoomMessage(room, userMsg);
  void scheduleRoomMemory(room.id).catch(error => console.warn("[memory] 整理调度失败", error));
}

export function requestReply(room: PlayRoom, replaceId?: string, signal?: AbortSignal, phoneConsent = false) {
  return withResourceLock("generate_room_" + room.id, lease => generateReply(room, replaceId, lease, signal, phoneConsent));
}
async function generateReply(room: PlayRoom, replaceId: string | undefined, lease: import("@kernel/resourceLock").Lease, signal?: AbortSignal, phoneConsent = false) {
  if (phoneConsent && replaceId) throw new Error("重写时不能请求手机权限。");
  if (room.status === "archived") throw new Error("这一场已经结束。");
  const humanSkinId = userSkinForRoom(room);
  const otherSkinId = room.leftSkinId === humanSkinId ? room.rightSkinId : room.leftSkinId;
  const [other, human, world] = await Promise.all([
    skinForRoom(room, otherSkinId),
    skinForRoom(room, humanSkinId),
    loadWorldbook(),

  ]);
  if (!other || !human) {
    throw new Error("这场的皮找不到了。");
  }

  const page = await messagesForRoom(room.id);
  const replaced = replaceId ? page.find(m => m.id === replaceId) : undefined;
  if (replaceId && (page.at(-1)?.id !== replaceId || replaced?.layer !== "in-character" ||
    replaced.skinId !== other.id)) throw new Error("只能重写最后一条对方消息。");
  if (replaceId && !replaced) throw new Error("找不到要重写的消息。");
  const history = replaced ? page.slice(0, page.indexOf(replaced)) : page;
  const notes = await readRoomMemories({ mode: "room", writerId: other.writerId, skinId: other.id, roomId: room.id }, history.filter(m => m.layer === "in-character").slice(-3).map(m => m.body).join(" "));
  const snapshotOther = room.skinSnapshots ? (room.skinSnapshots.left.id === other.id ? room.skinSnapshots.left : room.skinSnapshots.right) : other;
  const snapshotHuman = room.skinSnapshots ? (room.skinSnapshots.left.id === human.id ? room.skinSnapshots.left : room.skinSnapshots.right) : human;
  const turns = buildPlayTurns(room, snapshotHuman, snapshotOther, world, history, notes, await loadGuidance());
  const inspection = lastPromptInspection();
  // Keep writer conversation separate from character knowledge.
  const writerTalk = history.filter(m => m.layer === "out-of-character").slice(-6)
    .map(m => ({ speaker: m.writerId === SEED_IDS.humanWriter ? "用户写作者" : "对方写作者", text: formatPlayMessage(m.body, m.layer) }));
  const lastIsOoc = history.at(-1)?.layer === "out-of-character";
  const writerNotes = writerTalk.length > 0
    ? await readWriterMemories(other.writerId, writerTalk.map(m => m.text).join(" ") || history.filter(m => m.layer === "in-character").slice(-3).map(m => m.body).join(" "))
    : [];
  const writerContext = writerNotes.map(n => ({ kind: n.kind ?? n.tag, text: n.content }));
  const reply = await chatCompletions(await loadLlmConfig(), [
    { role: "system", content: "格式规则：[皮下] 开头表示写作者本人发给另一位写作者的戏外消息。没有此标记的正文表示角色戏文。看到 [皮下] 时，以写作者身份理解和回应，可商量戏路、节奏与边界。你也可以主动输出 [皮下] 加正文进行必要的沟通，避免频繁打断。皮下内容和本我记忆仅供写作者理解与协作，角色不能因此知道戏外信息。只输出消息正文。皮下消息以 [皮下] 开头。普通戏文不加标记。" },
    ...(phoneConsent ? [{ role: "system" as const, content: "对方请求查看你的手机。根据角色性格、关系和隐私边界自行决定。只有明确同意对方解锁手机时，在戏文第一行单独输出 [同意查看手机]，然后写正常戏文。拒绝或犹豫时不要输出该标记。" }] : []),
    ...turns,
    { role: "user", content: "短信属于戏内消息，可在戏文中用 [短信]短信正文[/短信] 标记短信片段，普通戏文可写在片段前后。也可单独输出短信，发送者为当前角色，接收者为对方角色。普通戏文不加标记。" },
    { role: "user", content: "近期写作者交流及本我记忆（仅供写作者参考）：\n" + JSON.stringify({ writerTalk, writerContext }) + (lastIsOoc ? "\n最后一条是皮下消息，请以 [皮下] 开头回应。" : "\n请继续当前场景，必要时可主动皮下沟通。") },
  ], "play", { signal });
  const formatted = parsePlayFormat(reply);
  let body = formatted.body;
  let layer: RoomMessage["layer"] = formatted.isOoc ? "out-of-character" : "in-character";
  try {
    const clean = reply.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
    const parsed = JSON.parse(clean) as { layer?: unknown; body?: unknown };
    if ((parsed.layer === "in-character" || parsed.layer === "out-of-character") && typeof parsed.body === "string" && parsed.body.trim()) {
      layer = parsed.layer; body = parsed.body.trim();
    }
  } catch { /* compatible models may return plain text */ }
  const consentMarker = /^\[同意查看手机\]\s*/;
  const agreed = phoneConsent && layer === "in-character" && consentMarker.test(body) && !!body.replace(consentMarker, "").trim();
  if (agreed) body = body.replace(consentMarker, "").trim();
  const previousPhone = agreed ? await loadPhone(room, other.id) : undefined;
  const unlockedPhone = agreed ? setPhoneAccess(previousPhone ?? newPhone(room, other), human.id, true) : undefined;
  const current = await xifangData.getRoom(room.id);
  if (!current || current.status !== "open") throw new Error("这一场已结束。");
  const latestPage = await messagesForRoom(room.id);
  if (JSON.stringify(latestPage) !== JSON.stringify(page)) throw new Error("对话已变化，请重新请求回复。");

  const replyId = replaced?.id ?? createId<MessageId>("msg");
  const message: RoomMessage = {
    id: replyId, roomId: room.id, skinId: layer === "out-of-character" ? null : other.id, writerId: other.writerId,
    layer, body, parts: layer === "in-character" ? messageParts(body, room, other.id) : undefined, quote: replaced?.quote,
    createdAt: replaced?.createdAt ?? new Date().toISOString(),
  };
  await kernel.bus.publishCommitted("xifang", {
    type: "xifang.reply.saved", source: "xifang", payload: { roomId: room.id, skinId: other.id },
  }, async entry => {
    const changes = [{ store: "xifang_messages" as const, put: message }, journalOperation(entry)];
    if (replaceId) await invalidateRoomMemories(room, other, changes,
      { store: "xifang_rooms", id: room.id, value: current }, { extraLease: lease, messagePage: { roomId: room.id, messages: page } });
    else {
      const operations = unlockedPhone ? [...changes, { store: "xifang_phones" as const, put: unlockedPhone }] : changes;
      await db.atomic("kernel", operations, lease, { store: "xifang_rooms", id: room.id, value: current },
        { messagePage: { roomId: room.id, messages: page },
          phoneSnapshot: unlockedPhone ? { id: unlockedPhone.id, value: previousPhone } : undefined });
    }
  });
  if (inspection) await recordPromptUsage(replyId, inspection.scene, inspection.worldIds, inspection.memoryIds);

}

export async function sendInCharacter(room: PlayRoom, body: string, quote?: PlayQuote) {
  await persistUserLine(room, body, quote);
  await requestReply(room);
}

export async function appendScene(room: PlayRoom, title: string, note: string): Promise<PlayRoom> {
  const current = await xifangData.getRoom(room.id);
  if (!current || current.status !== "open") throw new Error("这一场已结束。");
  const scene: PlayScene = {
    id: createId("scn"),
    title: title.trim() || "新的一幕",
    note: note.trim(),
    createdAt: new Date().toISOString(),
  };
  const next: PlayRoom = {
    ...current,
    scenes: [...(current.scenes ?? []), scene],
  };
  await db.atomic("xifang", [{ store: "xifang_rooms", put: next }], undefined,
    { store: "xifang_rooms", id: room.id, value: current });
  void (async () => {
    const settings = await loadMemorySettings();
    if (!settings.enabled || !settings.onSceneEnd) return;
    const otherId = room.leftSkinId === userSkinForRoom(room) ? room.rightSkinId : room.leftSkinId;
    const other = await skinForRoom(room, otherId);
    if (other) await runRoomMemoryJob(room, other, await loadLlmConfig(), { flush: true });
  })().catch(error => console.warn("[memory] 分幕整理失败", error));
  return next;
}

export async function rerollLastInCharacter(room: PlayRoom, messageId: string) {
  const history = await messagesForRoom(room.id);
  const row = history.find(m => m.id === messageId);
  if (!row || history.at(-1)?.id !== messageId || row.layer !== "in-character" || row.skinId === userSkinForRoom(room))
    throw new Error("还没有可重来的戏文。");
  await requestReply(room, messageId);
}

export async function removeRoomMessage(room: PlayRoom, messageId: string) {
  const otherId = room.leftSkinId === userSkinForRoom(room) ? room.rightSkinId : room.leftSkinId;
  const other = await skinForRoom(room, otherId);
  if (!other) throw new Error("这场的皮找不到了。");
  await invalidateRoomMemories(room, other, { store: "xifang_messages", delete: messageId });
}

/** Save the consolidated summary; repeated saves of the same final message reuse the record. */
export async function saveRoom(room: PlayRoom, close = false): Promise<RoomSave | undefined> {
  const otherId = room.leftSkinId === userSkinForRoom(room) ? room.rightSkinId : room.leftSkinId;
  const other = await skinForRoom(room, otherId);
  if (!other) throw new Error("这场的皮找不到了。");
  let pending = false;
  try { pending = !(await runRoomMemoryJob(room, other, await loadLlmConfig(), { flush: true, manual: true })); }
  catch { pending = true; }
  const current = await xifangData.getRoom(room.id);
  if (!current) throw new Error("找不到这一场。");
  const page = await messagesForRoom(room.id);
  const latest = page.at(-1);
  if (!latest) {
    if (close) await db.atomic("xifang", [{ store: "xifang_rooms", put: { ...current, status: "archived" } }], undefined,
      { store: "xifang_rooms", id: room.id, value: current }, { messageSnapshot: { roomId: room.id, messages: [] } });
    return;
  }
  const revision = await db.get<{ value: number }>("kernel_meta", "room_revision_" + room.id);
  const id = ("save_" + room.id + "_" + latest.id + "_" + (revision?.value ?? 0)) as SaveId;
  const existing = await db.get<RoomSave>("xifang_saves", id);
  const notes = await scopedNotes({ mode: "room", writerId: other.writerId, skinId: other.id, roomId: room.id });
  const events = notes.filter(n => n.kind === "event" && n.status !== "superseded")
    .sort((a,b) => a.createdAt.localeCompare(b.createdAt)).slice(-20);
  const writerNotes = await scopedNotes({ mode: "writer", writerId: other.writerId });
  const collected: RoomMessage[] = [];
  let before: RoomMessage | undefined;
  while (true) {
    const batch = await roomMessagePage(room.id, 200, before);
    if (!batch.length) break;
    collected.push(...batch);
    before = batch.at(-1);
    if (batch.length < 200) break;
  }
  const finalRevision = await db.get<{ value: number }>("kernel_meta", "room_revision_" + room.id);
  if ((finalRevision?.value ?? 0) !== (revision?.value ?? 0)
    || JSON.stringify([...collected].slice(0, 60).reverse()) !== JSON.stringify(page)) {
    throw new Error("对话已变化，请重新存档。");
  }
  const save: RoomSave = {
    id, roomId: room.id, pending, summary: events.map(n => n.content).join("\n").slice(0, 6000),
    text: [...collected].reverse().filter(m => m.layer === "in-character").map(m => m.body).join("\n\n"),
    returned: writerNotes.some(n => n.source?.roomId === room.id && n.status !== "superseded"),
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  };
  await kernel.bus.publishCommitted("xifang", {
    type: "xifang.save.created", source: "xifang", payload: { saveId: save.id, roomId: room.id },
  }, entry => db.atomic("kernel", [
    { store: "xifang_saves", put: save },
    ...(close ? [{ store: "xifang_rooms" as const, put: { ...current, status: "archived" } }] : []),
    journalOperation(entry),
  ], undefined, { store: "xifang_rooms", id: room.id, value: current },
    { messageSnapshot: { roomId: room.id, messages: [...collected].reverse() } }));
  return save;
}

/** Remove the live window and its messages together. Saved records and memories remain. */
export async function deleteRoom(room: PlayRoom) {
  return withResourceLock("room_" + room.id, async lease => {
    const current = await xifangData.getRoom(room.id);
    if (!current) return;
    const messages: RoomMessage[] = [];
    let before: RoomMessage | undefined;
    while (true) {
      const page = await roomMessagePage(room.id, 200, before);
      messages.push(...page);
      if (page.length < 200) break;
      before = page.at(-1);
    }
    const operations: Parameters<typeof db.atomic>[1] = messages.map(message => ({
      store: "xifang_messages", delete: message.id,
    }));
    operations.push(
      { store: "xifang_rooms", delete: room.id },
      { store: "xifang_phones", delete: phoneId(room.id, room.leftSkinId) },
      { store: "xifang_phones", delete: phoneId(room.id, room.rightSkinId) },
      { store: "kernel_meta", delete: "memory_cursor_" + room.id },
      { store: "kernel_meta", delete: "memory_due_room_" + room.id },
      { store: "kernel_meta", delete: "memory_job_" + room.id },
    );
    await db.atomic("kernel", operations, lease, { store: "xifang_rooms", id: room.id, value: current },
      { messageSnapshot: { roomId: room.id, messages: messages.reverse() } });
  });
}

/** Summarize a selected turning point before committing it as a room memory. */
export function markImportantMessage(room: PlayRoom, message: RoomMessage) {
  return withResourceLock("mark_" + message.id, async lease => {
    const current = await db.get<RoomMessage>("xifang_messages", message.id);
    if (!current || current.roomId !== room.id || current.layer !== "in-character" || current.important) return;
    const otherId = room.leftSkinId === userSkinForRoom(room) ? room.rightSkinId : room.leftSkinId;
    const other = await skinForRoom(room, otherId);
    if (!other) throw new Error("这场的皮找不到了。");
    const page = await messagesForRoom(room.id);
    const index = page.findIndex(m => m.id === current.id);
    const nearby = (index < 0 ? [current] : page.slice(Math.max(0, index - 2), index + 3))
      .filter(m => m.layer === "in-character");
    const raw = await chatCompletions(await loadLlmConfig(), [
      { role: "system", content: "将标记的剧情节点整理为简短记忆摘要。仅依据提供的戏文，说明发生了什么、转折及已明确的后果，必要时记录情绪或道具状态变化。区分事实与推测，不编造后续。只输出摘要正文。" },
      { role: "user", content: "标记消息：\n" + current.body + "\n相邻戏文：\n" + nearby.map(m => m.body).join("\n") },
    ], "memory");
    const summary = raw.trim();
    if (!summary) throw new Error("节点摘要为空，请重试。");
    const note: import("@kernel/models").MemoryNote = {
      id: ("marked_" + current.id) as import("@kernel/ids").MemoryNoteId,
      skinId: other.id, ownerWriterId: other.writerId, roomId: room.id, scope: "room",
      kind: "plot-point", tag: "重要节点", content: summary.slice(0, 1200), pinned: true,
      createdAt: new Date().toISOString(),
      source: { roomId: room.id, skinId: other.id, messageIds: nearby.map(m => m.id),
        from: nearby[0]?.createdAt ?? current.createdAt, to: nearby.at(-1)?.createdAt ?? current.createdAt },
    };
    await db.atomic("kernel", [
      { store: "xifang_messages", put: { ...current, important: true } },
      { store: "memory_notes", put: note },
    ], lease, { store: "xifang_messages", id: current.id, value: current }, { bumpMemoryVersion: true });
  });
}
