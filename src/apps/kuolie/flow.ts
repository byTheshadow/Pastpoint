import { kernel } from "@kernel/context";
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
    await kuolieData.putTrial({ ...trial, status: "expired" });
    const application = applications.find((row) => row.id === trial.applicationId);
    if (application && application.status === "active") {
      await kuolieData.putApplication({ ...application, status: "expired" });
    }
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
  if (row.status !== "pending") return;
  await kuolieData.putApplication({ ...row, status: "active" });
  const known = await kuolieData.listTrials();
  if (known.some((trial) => trial.applicationId === row.id)) return;
  const started = new Date();
  const trial: KuolieTrial = {
    id: createId<TrialId>("trl"),
    applicationId: row.id,
    writerA: row.fromWriterId,
    writerB: row.toWriterId,
    status: "active",
    startedAt: started.toISOString(),
    endsAt: trialEndsAt(started),
    lines: [],
  };
  await kuolieData.putTrial(trial);
  kernel.bus.publish("kuolie", {
    type: "kuolie.trial.started",
    source: "kuolie",
    payload: {
      trialId: trial.id,
      fromWriterId: row.fromWriterId,
      toWriterId: row.toWriterId,
    },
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
  if (!exists) {
    const friendship: Friendship = {
      id: createId<FriendshipId>("frn"),
      writerA: trial.writerA,
      writerB: trial.writerB,
      formedAt: new Date().toISOString(),
    };
    await kuolieData.putFriendship(friendship);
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
  await kuolieData.putTrial({ ...trial, status: "converted" });
  const applications = await kuolieData.listApplications();
  const application = applications.find((row) => row.id === trial.applicationId);
  if (application && application.status !== "converted") {
    await kuolieData.putApplication({ ...application, status: "converted" });
  }
  const other = trial.writerA === SEED_IDS.humanWriter ? trial.writerB : trial.writerA;
  try {
    await ensureMirrorForFriend(other);
  } catch {
    // 没配接口时好友关系仍成立，镜中我下次再生成。
  }
}
