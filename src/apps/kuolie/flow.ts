import { kernel } from "@kernel/context";
import { db } from "@kernel/storage";
import { withResourceLock } from "@kernel/resourceLock";
import { createId } from "@kernel/ids";
import type { FriendshipId, TrialId } from "@kernel/ids";
import type { Friendship, KuolieApplication, KuolieTrial, Writer } from "@kernel/models";
import { trialEndsAt } from "@kernel/rules";
import { SEED_IDS } from "@kernel/seed";
import { kuolieData } from "./data";
import { ensureMirrorForFriend } from "./generate";

export function isTrialWritable(trial: KuolieTrial) {
  if (trial.status !== "active") return false;
  return new Date(trial.endsAt).getTime() > Date.now();
}

export async function expireDueTrials() {
  const [trials, applications] = await Promise.all([
    kuolieData.listTrials(),
    kuolieData.listApplications(),
  ]);
  const now = Date.now();
  let changed = false;
  for (const trial of trials) {
    if (trial.status !== "active") continue;
    if (new Date(trial.endsAt).getTime() > now) continue;
    const application = applications.find((row) => row.id === trial.applicationId);
    await db.atomic("kuolie", [
      { store: "kuolie_trials", put: { ...trial, status: "expired" } },
      ...(application?.status === "active" ? [{ store: "kuolie_applications" as const, put: { ...application, status: "expired" } }] : []),
    ], undefined, { store: "kuolie_trials", id: trial.id, value: trial });
    kernel.bus.publish("kuolie", {
    type: "kuolie.trial.expired",
      source: "kuolie",
      payload: { trialId: trial.id },
    });
    changed = true;
  }
  return changed;
}

export async function acceptApplication(row: KuolieApplication) {
  return withResourceLock("kuolie_accept_" + row.id, async lease => {
  const current = await db.get<KuolieApplication>("kuolie_applications", row.id);
  if (!current || current.status !== "pending") return;
  const known = await kuolieData.listTrials();
  if (known.some((trial) => trial.applicationId === row.id)) return;
  const started = new Date();
  const trial: KuolieTrial = {
    id: createId<TrialId>("trl"),
    applicationId: current.id,
    writerA: current.fromWriterId,
    writerB: current.toWriterId,
    status: "active",
    startedAt: started.toISOString(),
    endsAt: trialEndsAt(started),
    lines: [],
  };
  await db.atomic("kuolie", [
    { store: "kuolie_applications", put: { ...current, status: "active" } },
    { store: "kuolie_trials", put: trial },
  ], lease, { store: "kuolie_applications", id: current.id, value: current });
  kernel.bus.publish("kuolie", {
    type: "kuolie.trial.started",
    source: "kuolie",
    payload: {
      trialId: trial.id,
      fromWriterId: row.fromWriterId,
      toWriterId: row.toWriterId,
    },
  });
  });
}

export async function autoAcceptIfSimulated(row: KuolieApplication, writers: Writer[]) {
  const target = writers.find((writer) => writer.id === row.toWriterId);
  if (!target || target.kind !== "simulated") return false;
  await acceptApplication(row);
  return true;
}

export function isTrialDue(trial: KuolieTrial) {
  if (trial.status !== "active") return false;
  return new Date(trial.endsAt).getTime() <= Date.now();
}

export async function convertToFriend(trial: KuolieTrial) {
  await withResourceLock("kuolie_friend_" + [trial.writerA, trial.writerB].sort().join("_"), async lease => {
  const current = await db.get<KuolieTrial>("kuolie_trials", trial.id);
  if (!current) throw new Error("找不到这条试聊。");
  trial = current;
  if (trial.status === "converted") return;
  if (trial.status !== "active" && trial.status !== "expired") {
    throw new Error("这条试聊不能再转好友。");
  }
  const friends = await kuolieData.listFriendships();
  const exists = friends.find(
    (row) =>
      (row.writerA === trial.writerA && row.writerB === trial.writerB) ||
      (row.writerA === trial.writerB && row.writerB === trial.writerA),
  );
  const friendship: Friendship = exists ?? {
      id: createId<FriendshipId>("frn"),
      writerA: trial.writerA,
      writerB: trial.writerB,
      formedAt: new Date().toISOString(),
    };
  const application = await db.get<KuolieApplication>("kuolie_applications", trial.applicationId);
  await db.atomic("kuolie", [
    ...(!exists ? [{ store: "kuolie_friendships" as const, put: friendship }] : []),
    { store: "kuolie_trials", put: { ...trial, status: "converted" } },
    ...(application ? [{ store: "kuolie_applications" as const, put: { ...application, status: "converted" } }] : []),
  ], lease, { store: "kuolie_trials", id: trial.id, value: trial });
  if (!exists) {
    kernel.bus.publish("kuolie", {
    type: "kuolie.friendship.formed",
      source: "kuolie",
      payload: {
        friendshipId: friendship.id,
        writerA: friendship.writerA,
        writerB: friendship.writerB,
      },
    });
  }
  });
  trial = (await db.get<KuolieTrial>("kuolie_trials", trial.id)) ?? trial;
  const other = trial.writerA === SEED_IDS.humanWriter ? trial.writerB : trial.writerA;
  try {
    await ensureMirrorForFriend(other);
  } catch {
    // 没配接口时好友关系仍成立，镜中我下次再生成。
  }
}
