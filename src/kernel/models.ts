import type { AppId } from "./apps";
import type {
  ApplicationId,
  CircleEventId,
  FriendshipId,
  InboxItemId,
  MessageId,
  PostId,
  RecordId,
  RoomId,
  SaveId,
  SkinId,
  TrialId,
  MemoryNoteId,
  WorldbookBookId,
  WorldbookEntryId,
  WriterId,
} from "./ids";

export type WriterKind = "human" | "simulated";

export type Writer = {
  id: WriterId;
  kind: WriterKind;
  cn: string;
  bio: string;
  style: string;
  boundaries: string[];
  onlineHint: string;
  createdAt: string;
};

export type Skin = {
  id: SkinId;
  writerId: WriterId;
  name: string;
  /** 旧字段，新编辑走 background。 */
  summary: string;
  /** 旧字段，新编辑走 extra。 */
  voice: string;
  isMain: boolean;
  /** 背景 */
  background?: string;
  /** 经历 */
  history?: string;
  /** 补充 */
  extra?: string;
  /** 镜中我：皮上人设。约戏生成时就有；扩列要到正式好友才按需生成。 */
  mirror?: string;
  /** 皮的头像，data URL。 */
  avatar?: string;
};

export type MeProfile = {
  id: "self";
  nick: string;
  signature: string;
  photos: [string | null, string | null, string | null];
  /** 扩列里本人头像。不走 WriterMark 兜底。 */
  plazaAvatar?: string | null;
  /** 扩列上栏 ticker 已关掉的申请 id，不删申请本身。 */
  dismissedAppNoticeIds?: string[];
  /** 试聊到期「成为好友？」已问过的 trial id。 */
  promptedTrialIds?: string[];
};

export type WorldbookBookScope = "global" | "kuolie" | "yuexi";

export type WorldbookScopeKind = "global" | "kuolie" | "yuexi" | "skin" | "room";

export type WorldbookScope =
  | { kind: "global" }
  | { kind: "kuolie" }
  | { kind: "yuexi" }
  | { kind: "skin"; skinId: SkinId }
  | { kind: "room"; roomId: RoomId };

export type WorldbookTrigger = "always" | "keyword";

/** 这条说明会进哪些生成。 */
export type WorldbookPipe = "play" | "trial" | "kuolie-feed" | "yuexi-feed";

export type WorldbookTarget = { skinId?: SkinId; roomId?: RoomId };

export type WorldbookBook = {
  target?: WorldbookTarget;
  id: WorldbookBookId;
  title: string;
  enabled: boolean;
  scope: WorldbookBookScope;
  color: string;
  cover?: string;
  createdAt: string;
};

export type WorldbookEntry = {
  /** Resolved from the parent book when loading prompts. */
  bookTarget?: WorldbookTarget;
  bookScope?: WorldbookBookScope;
  id: WorldbookEntryId;
  bookId: WorldbookBookId;
  title: string;
  content: string;
  enabled: boolean;
  scope: WorldbookScope;
  trigger: WorldbookTrigger;
  keywords: string[];
  pipes?: WorldbookPipe[];
};

export type IntroFace =
  | "berry"
  | "letter"
  | "chip"
  | "bubble"
  | "ticket"
  | "quote"
  | "os"
  | "strip"
  | "box"
  | "editorial";

export type KuoliePost = {
  id: PostId;
  writerId: WriterId;
  body: string;
  want: string;
  createdAt: string;
  /** 卡片短句。旧帖没有时，页面改用 body 或写作者简介。 */
  blurb?: string;
  cn?: string;
  tags?: string[];
  /** Card face id. Unknown ids fall back in the face registry. */
  face?: IntroFace | string;
};

export type TrialStatus = "pending" | "active" | "expired" | "converted" | "declined";

export type KuolieApplication = {
  id: ApplicationId;
  fromWriterId: WriterId;
  toWriterId: WriterId;
  postId: PostId | null;
  reason: string;
  status: TrialStatus;
  createdAt: string;
};

export type TrialLine = {
  id: string;
  writerId: WriterId;
  body: string;
  createdAt: string;
  quote?: { body: string; writerId: WriterId; name?: string };
};

export type KuolieTrial = {
  id: TrialId;
  applicationId: ApplicationId;
  writerA: WriterId;
  writerB: WriterId;
  status: "active" | "expired" | "converted";
  startedAt: string;
  endsAt: string;
  /** 皮下试聊记录。不进对戏房。 */
  lines?: TrialLine[];
};

export type Friendship = {
  id: FriendshipId;
  writerA: WriterId;
  writerB: WriterId;
  formedAt: string;
};

export type YuexiPost = {
  id: PostId;
  writerId: WriterId;
  skinId: SkinId;
  title: string;
  premise: string;
  relationWanted: string;
  style: string;
  slots: 1;
  filled: boolean;
  createdAt: string;
};

export type YuexiApplication = {
  id: ApplicationId;
  postId: PostId;
  fromWriterId: WriterId;
  fromSkinId: SkinId;
  reason: string;
  status: "pending" | "trying" | "formal" | "declined";
  createdAt: string;
};

export type RoomKind = "play";

export type PlayScene = {
  id: string;
  title: string;
  note: string;
  createdAt: string;
};

export type PlayRoom = {
  id: RoomId;
  kind: RoomKind;
  /** 先试戏，双方愿意再转正式场。 */
  stage: "try" | "formal";
  leftSkinId: SkinId;
  rightSkinId: SkinId;
  userSkinId?: SkinId;
  relation: string;
  status: "open" | "archived";
  fromPostId: PostId | null;
  createdAt: string;
  /** 这一场里的幕。不升 IDB 版本，挂在房间上。 */
  scenes?: PlayScene[];
  /** Display-only avatars for this room. Shared skins remain unchanged. */
  displayAvatars?: { user?: string; char?: string };
  /** Opening-time skin definitions, preserved independently of later edits. */
  skinSnapshots?: { left: Skin; right: Skin };
};

export type RoomMessageLayer = "in-character" | "out-of-character";

export type PlayMessagePart =
  | { type: "text"; text: string }
  | { type: "sms"; text: string; senderSkinId: SkinId; recipientSkinId: SkinId };

export type RoomMessage = {
  id: MessageId;
  roomId: RoomId;
  skinId: SkinId | null;
  writerId: WriterId;
  layer: RoomMessageLayer;
  important?: boolean;
  phoneShare?: { ownerSkinId: string; pageId?: string };
  phoneUpdates?: Array<{ action: "add" | "edit"; app: "messages" | "notes" | "photos" }>;
  parts?: PlayMessagePart[];
  body: string;
  createdAt: string;
  quote?: { body: string; writerId: WriterId; name?: string };
};

export type RoomSave = {
  /** Explicit private collection of in-character text at save time. */
  text?: string;
  pending?: boolean;
  id: SaveId;
  roomId: RoomId;
  summary: string;
  returned: boolean;
  createdAt: string;
};

export type PlayRecord = {
  id: RecordId;
  roomId: RoomId;
  title: string;
  excerpt: string;
  published: boolean;
  createdAt: string;
};

export type InboxKind = "kuolie-apply" | "yuexi-invite" | "card";

export type InboxItem = {
  id: InboxItemId;
  kind: InboxKind;
  title: string;
  body: string;
  read: boolean;
  refApp: AppId;
  refId: string;
  createdAt: string;
};

export type CircleEvent = {
  id: CircleEventId;
  title: string;
  body: string;
  occurredAt: string;
};

export type KvPair = {
  key: string;
  value: string;
};

export type MemoryNoteTag = "关键剧情" | "性格偏好" | "重要约定" | "细节习惯" | "明确边界" | "重要节点" | "重要道具";

export type MemoryNote = {
  id: MemoryNoteId;
  skinId: SkinId;
  roomId: RoomId | null;
  tag: MemoryNoteTag;
  content: string;
  pinned: boolean;
  createdAt: string;
  /** Ownership and provenance for automatically consolidated memories. */
  ownerWriterId?: WriterId;
  scope?: "writer" | "room";
  kind?: "event" | "plot-point" | "prop" | "emotion" | "preference" | "boundary" | "reflection" | "relationship";
  relationship?: { familiarity: number; trust: number; willingness: number; affinity: number; description: string };
  source?: {
    roomId?: RoomId;
    trialId?: TrialId;
    lineIds?: string[];
    skinId?: SkinId;
    partnerSkinId?: SkinId;
    messageIds?: MessageId[];
    memoryIds?: MemoryNoteId[];
    from?: string;
    to?: string;
  };
  importance?: number;
  confidence?: number;
  status?: "active" | "superseded";
  /** 未绑这一场时，用户自写的窗口名。 */
  windowLabel?: string;
};
