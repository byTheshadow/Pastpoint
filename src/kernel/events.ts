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
export type JournalEntry = { event: BusEvent; attempts: number };
export type EventJournal = {
  save(entry: JournalEntry): Promise<void>;
  remove(id: string): Promise<void>;
  list(): Promise<JournalEntry[]>;
  get(id: string): Promise<JournalEntry | undefined>;
  exclusive<T>(id: string, work: () => Promise<T>): Promise<T>;
};

const DURABLE = new Set<DomainEvent["type"]>([
  "yuexi.application.accepted", "xifang.room.promoted", "xifang.reply.saved", "xifang.save.created",
]);

export class EventBus {
  private handlers = new Map<string, Set<Handler>>();
  private dead: BusEvent[] = [];
  private retrySafe = new WeakSet<Handler>();
  private active = new Set<string>();
  constructor(private journal?: EventJournal) {}

  private rememberDead(event: BusEvent) {
    if (!this.dead.some(row => row.id === event.id)) this.dead.push(event);
    if (this.dead.length > 100) this.dead.shift();
  }

  private async deliver(handler: Handler, event: BusEvent) {
    try { await handler(event); }
    catch {
      if (!this.retrySafe.has(handler)) { this.rememberDead(event); return; }
      await new Promise(resolve => setTimeout(resolve, 1000));
      try { await handler(event); } catch { this.rememberDead(event); }
    }
  }

  private async deliverJournal(entry: JournalEntry, includeFailed = false) {
    const { event } = entry;
    if (!this.journal || this.active.has(event.id)) return;
    const handlers = [...(this.handlers.get(event.type) ?? [])];
    if (!handlers.length || handlers.some(h => !this.retrySafe.has(h))) return;
    const journal = this.journal;
    this.active.add(event.id);
    try {
      await journal.exclusive(event.id, async () => {
        const current = await journal.get(event.id);
        if (!current || (!includeFailed && current.attempts >= 3)) return;
        const next = { event, attempts: current.attempts + 1 };
        await journal.save(next);
        try {
          for (const handler of handlers) await handler(event);
          await journal.remove(event.id);
        } catch {
          if (next.attempts >= 3) this.rememberDead(event);
          else setTimeout(() => { void this.deliverJournal(next).catch(() => {}); }, 2000 * next.attempts);
        }
      });
    } catch {
      // Another tab may be consuming the event; its journal remains available.
    } finally { this.active.delete(event.id); }
  }
  /** Persist the domain change and its outbox entry in the same transaction. */
  async publishCommitted(source: AppId, event: DomainEvent, commit: (entry: JournalEntry) => Promise<void>) {
    assertAppMayPublish(source, event);
    if (!this.journal || !DURABLE.has(event.type)) throw new Error("事件不支持事务提交");
    const wrapped: BusEvent = { ...event, id: crypto.randomUUID(), at: new Date().toISOString() };
    const entry = { event: wrapped, attempts: 0 };
    await commit(entry);
    void this.deliverJournal(entry).catch(() => this.rememberDead(wrapped));
    return wrapped;
  }

  publish(source: AppId, event: DomainEvent) {
    assertAppMayPublish(source, event);
    const wrapped: BusEvent = { ...event, id: crypto.randomUUID(), at: new Date().toISOString() };
    if (this.journal && DURABLE.has(event.type)) {
      const entry = { event: wrapped, attempts: 0 };
      void this.journal.save(entry).then(() => this.deliverJournal(entry))
        .catch(() => this.rememberDead(wrapped));
      return wrapped;
    }
    const handlers = this.handlers.get(event.type);
    if (!handlers?.size) { if (DURABLE.has(event.type)) this.rememberDead(wrapped); }
    else for (const handler of handlers) void this.deliver(handler, wrapped);
    return wrapped;
  }

  /** Replay after all subscribers have registered. */
  async resume(includeFailed = false) {
    if (!this.journal) return;
    const entries = (await this.journal.list()).filter(entry => includeFailed || entry.attempts < 3);
    let index = 0;
    const worker = async () => {
      while (index < entries.length) await this.deliverJournal(entries[index++], includeFailed);
    };
    await Promise.all(Array.from({ length: Math.min(3, entries.length) }, worker));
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
