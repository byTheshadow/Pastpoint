import { db } from "./storage";
import type { MemoryNote } from "./models";

export type MemoryContext =
  | { mode: "writer"; writerId: string }
  | { mode: "room"; writerId: string; skinId: string; roomId: string };

export const MAX_REPLY_MEMORIES = 20;

/** Check scope before ranking. Writer summaries never enter a room context. */
export function mayReadMemory(note: MemoryNote, context: MemoryContext): boolean {
  if (note.status === "superseded") return false;
  if (context.mode === "writer") {
    return note.scope === "writer" && note.ownerWriterId === context.writerId;
  }
  return note.scope !== "writer"
    && (!note.ownerWriterId || note.ownerWriterId === context.writerId)
    && note.skinId === context.skinId && note.roomId === context.roomId;
}

export function rankMemories(notes: MemoryNote[], context: MemoryContext, query: string): MemoryNote[] {
  const words = query.toLowerCase().split(/[\s，。！？、,.!?]+/).filter(w => w.length > 1);
  const score = (n: MemoryNote) => {
    const hits = words.filter(w => n.content.toLowerCase().includes(w)).length;
    return (n.kind === "boundary" ? 1000 : 0) + (n.pinned ? 20 : 0)
      + hits * 4 + (n.importance ?? 0) * 2;
  };
  const allowed = notes.filter(n => mayReadMemory(n, context));
  const latestRelationship = allowed.filter(n => n.kind === "relationship").sort((a,b) => b.createdAt.localeCompare(a.createdAt))[0];
  return allowed.filter(n => n.kind !== "relationship" || n.id === latestRelationship?.id)
    .sort((a, b) => score(b) - score(a) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, MAX_REPLY_MEMORIES);
}

export function scopedNotes(context: MemoryContext) {
  const index = context.mode === "room" ? "skin_room" : "writer_scope";
  const key = context.mode === "room" ? [context.skinId, context.roomId] : [context.writerId, "writer"];
  return db.indexReduce<MemoryNote, MemoryNote[]>("memory_notes", index, IDBKeyRange.only(key),
    [], (rows, note) => { if (mayReadMemory(note, context)) rows.push(note); return rows; });
}

async function readRanked(context: MemoryContext, query: string) {
  const index = context.mode === "room" ? "skin_room" : "writer_scope";
  const key = context.mode === "room" ? [context.skinId, context.roomId] : [context.writerId, "writer"];
  return db.indexReduce<MemoryNote, MemoryNote[]>("memory_notes", index, IDBKeyRange.only(key),
    [], (rows, note) => rankMemories([...rows, note], context, query));
}

export function readRoomMemories(context: Extract<MemoryContext, { mode: "room" }>, query: string) {
  return readRanked(context, query);
}
export function readWriterMemories(writerId: string, query: string) {
  return readRanked({ mode: "writer", writerId }, query);
}

/** Apply elapsed-time decay at read time, leaving the source record intact. */
export function currentRelationship(note: MemoryNote, now = Date.now()) {
  if (!note.relationship) return undefined;
  const days = Math.max(0, (now - Date.parse(note.createdAt)) / 86400000);
  const factor = Math.exp(-days / 90);
  const r = note.relationship;
  return { ...r, familiarity: r.familiarity, trust: r.trust,
    willingness: r.willingness * factor, affinity: r.affinity * factor };
}
export function latestRelationship(context: MemoryContext) {
  const index = context.mode === "room" ? "skin_room" : "writer_scope";
  const key = context.mode === "room" ? [context.skinId, context.roomId] : [context.writerId, "writer"];
  return db.indexReduce<MemoryNote, MemoryNote | undefined>("memory_notes", index, IDBKeyRange.only(key),
    undefined, (latest, note) => mayReadMemory(note, context) && note.relationship &&
      (!latest || note.createdAt > latest.createdAt) ? note : latest);
}