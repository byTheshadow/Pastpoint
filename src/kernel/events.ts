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

type Handler = (event: BusEvent) => void;

export class EventBus {
  private handlers = new Map<string, Set<Handler>>();
  private dead: BusEvent[] = [];

  publish(event: DomainEvent) {
    const wrapped: BusEvent = {
      ...event,
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
    };
    const set = this.handlers.get(event.type);
    if (!set || set.size === 0) {
      this.dead.push(wrapped);
      return wrapped;
    }
    for (const handler of set) {
      try {
        handler(wrapped);
      } catch (error) {
        console.error(`[bus] handler failed for ${event.type}`, error);
      }
    }
    return wrapped;
  }

  subscribe(type: DomainEvent["type"], handler: Handler) {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
    }
    set.add(handler);
    return () => {
      set.delete(handler);
    };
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
