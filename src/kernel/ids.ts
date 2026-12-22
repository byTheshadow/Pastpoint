export type Brand<T, B extends string> = T & { readonly __brand: B };

export type WriterId = Brand<string, "WriterId">;
export type SkinId = Brand<string, "SkinId">;
export type PostId = Brand<string, "PostId">;
export type ApplicationId = Brand<string, "ApplicationId">;
export type TrialId = Brand<string, "TrialId">;
export type FriendshipId = Brand<string, "FriendshipId">;
export type RoomId = Brand<string, "RoomId">;
export type MessageId = Brand<string, "MessageId">;
export type SaveId = Brand<string, "SaveId">;
export type RecordId = Brand<string, "RecordId">;
export type InboxItemId = Brand<string, "InboxItemId">;
export type WorldbookEntryId = Brand<string, "WorldbookEntryId">;
export type WorldbookBookId = Brand<string, "WorldbookBookId">;
export type CircleEventId = Brand<string, "CircleEventId">;
export type MemoryNoteId = Brand<string, "MemoryNoteId">;

export function createId<T extends string>(prefix: string): T {
  const rand = crypto.randomUUID();
  return `${prefix}_${rand}` as T;
}
