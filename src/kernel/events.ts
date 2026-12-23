import type { AppId } from "./apps";
import type {
  ApplicationId,
  CircleEventId,
  FriendshipId,
  PostId,
  RecordId,
  RoomId,
  SaveId,
  SkinId,
  TrialId,
  WriterId,
} from "./ids";

export type DomainEvent =
  | {
      type: "kuolie.trial.started";
      source: "kuolie";
      payload: { trialId: TrialId; fromWriterId: WriterId; toWriterId: WriterId };
    }
  | {
      type: "kuolie.trial.expired";
      source: "kuolie";
      payload: { trialId: TrialId };
    }
  | {
      type: "kuolie.friendship.formed";
      source: "kuolie";
      payload: { friendshipId: FriendshipId; writerA: WriterId; writerB: WriterId };
    }
  | {
      type: "yuexi.application.accepted";
      source: "yuexi";
      payload: {
        applicationId: ApplicationId;
        postId: PostId;
        userSkinId: SkinId;
        partnerSkinId: SkinId;
        relation: string;
        stage?: "try" | "formal";
      };
    }
  | {
      type: "xifang.room.opened";
      source: "xifang";
      payload: { roomId: RoomId; leftSkinId: SkinId; rightSkinId: SkinId };
    }
  | {
      type: "xifang.room.promoted";
      source: "xifang";
      payload: { roomId: RoomId; fromPostId: PostId | null };
    }
  | {
      type: "xifang.room.viewed";
      source: "xifang";
      payload: { roomId: RoomId; skinId: SkinId };
    }
  | {
      type: "xifang.reply.saved";
      source: "xifang";
      payload: { roomId: RoomId; skinId: SkinId };
    }
  | {
      type: "xifang.save.created";
      source: "xifang";
      payload: { saveId: SaveId; roomId: RoomId };
    }
  | {
      type: "xilu.record.published";
      source: "xilu";
      payload: { recordId: RecordId; roomId: RoomId };
    }
  | {
      type: "circle.event.occurred";
      source: "home";
      payload: { eventId: CircleEventId };
    };

export type BusEvent = DomainEvent & {
  id: string;
  at: string;
};

type Handler = (event: BusEvent) => void | Promise<void>;

export class EventBus {
  private handlers = new Map<string, Set<Handler>>();
  private dead: BusEvent[] = [];
  private retrySafe = new WeakSet<Handler>();

  private rememberDead(event: BusEvent) {
    if (!this.dead.some(row => row.id === event.id)) this.dead.push(event);
    if (this.dead.length > 100) this.dead.shift();
  }

  private async deliver(handler: Handler, event: BusEvent) {
    try {
      await handler(event);
    } catch {
      if (!this.retrySafe.has(handler)) { this.rememberDead(event); return; }
      // Retry only subscribers explicitly marked idempotent.
      await new Promise(resolve => setTimeout(resolve, 1000));
      try { await handler(event); }
      catch { this.rememberDead(event); }
    }
  }

  publish(source: AppId, event: DomainEvent) {
    assertAppMayPublish(source, event);
    const wrapped: BusEvent = { ...event, id: crypto.randomUUID(), at: new Date().toISOString() };
    const set = this.handlers.get(event.type);
    if (!set?.size) {
      this.rememberDead(wrapped);
      return wrapped;
    }
    for (const handler of set) void this.deliver(handler, wrapped);
    return wrapped;
  }

  subscribe(type: DomainEvent["type"], handler: Handler, options?: { retrySafe?: boolean }) {
    if (options?.retrySafe) this.retrySafe.add(handler);
    let set = this.handlers.get(type);
    if (!set) { set = new Set(); this.handlers.set(type, set); }
    set.add(handler);
    return () => { set.delete(handler); };
  }

  drainDeadLetter() {
    const copy = [...this.dead];
    this.dead = [];
    return copy;
  }
}


export function assertAppMayPublish(source: AppId, event: DomainEvent) {
  if (event.source !== source) {
    throw new Error(`App ${source} cannot publish ${event.type} owned by ${event.source}`);
  }
}
