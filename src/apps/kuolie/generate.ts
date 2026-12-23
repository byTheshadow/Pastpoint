import { withResourceLock } from "@kernel/resourceLock";
import { consolidateTrial, changeTrialHistory, trimTrialHistory } from "@kernel/memoryConsolidation";
import { loadGuidance } from "@kernel/guidance";
import { readWriterMemories } from "@kernel/memoryAccess";
import { loadLlmConfig } from "@apps/settings/config";
import { FACE_IDS } from "@apps/kuolie/faces";
import { createId } from "@kernel/ids";
import { LlmError, chatCompletions } from "@kernel/llm";
import type { KuoliePost, KuolieTrial, Skin, Writer } from "@kernel/models";
import { packSkinFields } from "@kernel/skin";
import { buildFeedTurns, loadWorldbook, buildTrialTurns } from "@kernel/prompt";
import { lastPromptInspection } from "@kernel/promptAssembly";
import { recordPromptUsage } from "@kernel/promptUsage";
import { SEED_IDS } from "@kernel/seed";
import { db } from "@kernel/storage";
import type { PostId, SkinId, WriterId } from "@kernel/ids";
import { kuolieData } from "./data";

export const FEED_CAP = 50;
export const HUMAN_INTRO_CAP = 16;
export const TRIAL_LINE_CAP = 80;
export const NOTICE_ID_CAP = 48;
const BATCH = 4;
const CORE_WRITERS = new Set<string>([SEED_IDS.humanWriter, SEED_IDS.lampWriter]);

type DraftCard = {
  cn: string;
  bio: string;
  style: string;
  boundaries: string[];
  tags: string[];
  want: string;
  onlineHint: string;
  blurb: string;
  face: string;
};

export async function capKuolieFeed() {
  let posts = await kuolieData.listPosts();
  posts.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  async function drop(post: KuoliePost) {
    await kuolieData.deletePost(post.id);
    posts = posts.filter((row) => row.id !== post.id);
  }

  const humans = () => posts.filter((row) => row.writerId === SEED_IDS.humanWriter);
  while (humans().length > HUMAN_INTRO_CAP) {
    const oldestHuman = humans()[0];
    if (!oldestHuman) break;
    await drop(oldestHuman);
  }

  while (posts.length > FEED_CAP) {
    const oldestOther = posts.find((row) => row.writerId !== SEED_IDS.humanWriter);
    if (!oldestOther) break;
    await drop(oldestOther);
  }

  await pruneOrphanWriters(posts);
}

export async function pruneKuolieRecords() {
  const [applications, trials] = await Promise.all([
    kuolieData.listApplications(),
    kuolieData.listTrials(),
  ]);

  for (const trial of trials) {
    if (trial.status === "expired") continue;
    const lines = trial.lines ?? [];
    if (lines.length <= TRIAL_LINE_CAP) continue;
    await trimTrialHistory(trial, TRIAL_LINE_CAP);
  }

  for (const row of applications) {
    if (row.status === "declined") {
      await kuolieData.deleteApplication(row.id);
      continue;
    }
    const inboundDemo =
      row.status === "pending" &&
      row.toWriterId === SEED_IDS.humanWriter &&
      row.fromWriterId !== SEED_IDS.humanWriter;
    if (!inboundDemo) continue;
    const trial = trials.find((item) => item.applicationId === row.id);
    if (trial && (trial.status === "active" || trial.status === "converted")) continue;
    await kuolieData.deleteApplication(row.id);
  }
}

export async function generateKuolieBatch() {
  const [cfg, world] = await Promise.all([loadLlmConfig(), loadWorldbook()]);
  const faces = FACE_IDS.join("、");
  const recent = await kuolieData.listPosts();
  const context = recent.slice(-20).map(row => row.blurb + " " + row.want).join("\n");
  const turns = buildFeedTurns("kuolie-feed", world, context,
    "为扩列广场生成模拟写作者本人自介。只输出 JSON 数组。每项字段：cn, bio, style, boundaries(字符串数组), tags(1到3个字符串), want, onlineHint, blurb, face。不要生成镜中我。雷点放在 boundaries。face 必须是：" + faces,
    `生成 ${BATCH} 条互不相同的本人自介。`, await loadGuidance());
  const inspection = lastPromptInspection();
  const text = await chatCompletions(cfg, turns, "kuolie-feed");
  if (inspection) await recordPromptUsage(crypto.randomUUID(), inspection.scene, inspection.worldIds, inspection.memoryIds);
  const cards = parseCards(text);
  if (cards.length === 0) {
    throw new LlmError("模型没有给出可用的自介。", "empty");
  }
  const now = Date.now();
  for (const [index, card] of cards.entries()) {
    const writer: Writer = {
      id: createId<WriterId>("wtr"),
      kind: "simulated",
      cn: card.cn,
      bio: card.bio,
      style: card.style,
      boundaries: card.boundaries.slice(0, 4),
      onlineHint: card.onlineHint,
      createdAt: new Date(now + index).toISOString(),
    };
    await db.put("kernel", "kernel_writers", writer);
    const post: KuoliePost = {
      id: createId<PostId>("pst"),
      writerId: writer.id,
      body: card.blurb,
      want: card.want,
      createdAt: new Date(now + index + 1).toISOString(),
      blurb: card.blurb,
      cn: card.cn,
      tags: card.tags.slice(0, 3),
      face: FACE_IDS.includes(card.face as (typeof FACE_IDS)[number]) ? card.face : "chip",
    };
    await kuolieData.putPost(post);
  }
  await capKuolieFeed();
}

async function pruneOrphanWriters(posts: KuoliePost[]) {
  const used = new Set<string>(posts.map((row) => row.writerId));
  const [apps, trials, friends, skins, writers] = await Promise.all([
    kuolieData.listApplications(),
    kuolieData.listTrials(),
    kuolieData.listFriendships(),
    db.getAll<{ id: string; writerId: string }>("kernel_skins"),
    db.getAll<Writer>("kernel_writers"),
  ]);
  for (const row of apps) {
    used.add(row.fromWriterId);
    used.add(row.toWriterId);
  }
  for (const row of trials) {
    used.add(row.writerA);
    used.add(row.writerB);
  }
  for (const row of friends) {
    used.add(row.writerA);
    used.add(row.writerB);
  }
  for (const row of skins) used.add(row.writerId);

  for (const writer of writers) {
    if (CORE_WRITERS.has(writer.id)) continue;
    if (used.has(writer.id)) continue;
    if (writer.kind !== "simulated") continue;
    await db.delete("kernel", "kernel_writers", writer.id);
  }
}

async function generateTrialLine(trial: KuolieTrial, writers: Writer[]) {
  const otherId = trial.writerA === SEED_IDS.humanWriter ? trial.writerB : trial.writerA;
  const me = writers.find(row => row.id === SEED_IDS.humanWriter);
  const other = writers.find(row => row.id === otherId);
  if (!me || !other) throw new LlmError("试聊的写作者找不到了。", "empty");
  const world = await loadWorldbook();
  const notes = await readWriterMemories(other.id, (trial.lines ?? []).slice(-3).map(m => m.body).join(" "));
  const turns = buildTrialTurns(me, other, world, (trial.lines ?? []).slice(-40), notes, await loadGuidance());
  const inspection = lastPromptInspection();
  const reply = await chatCompletions(await loadLlmConfig(), turns, "trial");
  if (inspection) await recordPromptUsage(crypto.randomUUID(), inspection.scene, inspection.worldIds, inspection.memoryIds);
  return { other, line: { id: createId("tln"), writerId: other.id, body: reply, createdAt: new Date().toISOString() } };
}

export async function replyToTrial(trial: KuolieTrial, writers: Writer[]) {
  const result = await withResourceLock("generate_trial_" + trial.id, async lease => {
    const current = await db.get<KuolieTrial>("kuolie_trials", trial.id);
    if (!current || current.status !== "active" || Date.parse(current.endsAt) <= Date.now() || JSON.stringify(current) !== JSON.stringify(trial))
      throw new Error("试聊已变化，请刷新后重试。");
    const { other, line } = await generateTrialLine(current, writers);
    if (Date.parse(current.endsAt) <= Date.now()) throw new Error("窗已经合上。");
    const next = { ...current, lines: [...(current.lines ?? []), line] };
    await db.atomic("kuolie", [{ store: "kuolie_trials", put: next }], lease,
      { store: "kuolie_trials", id: trial.id, value: current });
    return { other, next };
  });
  void loadLlmConfig().then(cfg => consolidateTrial(result.next, result.other, cfg))
    .catch(error => console.warn("[memory] 皮下整理失败", error));
  return result.next;
}

export async function rerollTrialReply(trial: KuolieTrial, writers: Writer[]) {
  const last = trial.lines?.at(-1);
  if (!last || last.writerId === SEED_IDS.humanWriter) throw new Error("还没有可重来的回复。");
  return rerollTrialLine(trial, writers, last.id);
}

export async function rerollTrialLine(trial: KuolieTrial, writers: Writer[], lineId: string) {
  if (trial.status !== "active" || Date.parse(trial.endsAt) <= Date.now()) throw new Error("这条试聊已结束。");
  const lines = [...(trial.lines ?? [])];
  const idx = lines.findIndex(row => row.id === lineId);
  if (idx < 0 || lines[idx].writerId === SEED_IDS.humanWriter) throw new Error("找不到可重来的回复。");
  const before = lines.slice(0, idx);
  const { other, line } = await generateTrialLine({ ...trial, lines: before }, writers);
  if (Date.parse(trial.endsAt) <= Date.now()) throw new Error("这条试聊已结束。");
  lines[idx] = { ...line, id: lines[idx].id, createdAt: lines[idx].createdAt };
  const merged = { ...trial, lines };
  await changeTrialHistory(trial.id, other.id, merged, trial);
  return merged;
}

export async function ensureMirrorForFriend(writerId: string) {
  if (writerId === SEED_IDS.humanWriter) return;
  const skins = await db.getAll<Skin>("kernel_skins");
  const existing = skins.find((row) => row.writerId === writerId && row.mirror);
  if (existing) return;
  const writer = await db.get<Writer>("kernel_writers", writerId);
  if (!writer) return;
  const world = await loadWorldbook();
  const turns = buildFeedTurns("kuolie-feed", world, writer.cn + " " + writer.bio + " " + writer.style,
    "现在他们已成为好友。为这位写作者按需生成一份镜中我（皮上人设）。只输出 JSON：name, background, history, extra。四栏分别是名字、背景、经历、补充。",
    `写作者本人：${writer.cn}。 ${writer.bio} 文风 ${writer.style}。`, await loadGuidance(), "mirror");
  const inspection = lastPromptInspection();
  const text = await chatCompletions(await loadLlmConfig(), turns, "mirror");
  if (inspection) await recordPromptUsage(crypto.randomUUID(), inspection.scene, inspection.worldIds, inspection.memoryIds);
  const rec = parseObject(text);
  const name = str(rec?.name) || writer.cn;
  const background = str(rec?.background) || str(rec?.summary) || writer.bio;
  const history = str(rec?.history);
  const extra = str(rec?.extra) || str(rec?.voice) || writer.style;
  const packed = packSkinFields({
    id: createId<SkinId>("skn"),
    writerId: writer.id,
    name,
    background,
    history,
    extra,
    isMain: true,
  });
  let skin = skins.find((row) => row.writerId === writerId && row.isMain);
  if (!skin) {
    skin = packed;
  } else {
    skin = { ...skin, ...packed, id: skin.id };
  }
  await db.put("kernel", "kernel_skins", skin);
}

function parseObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function parseCards(text: string): DraftCard[] {
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start < 0 || end <= start) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((row) => {
      if (!row || typeof row !== "object") return null;
      const rec = row as Record<string, unknown>;
      const cn = str(rec.cn);
      const bio = str(rec.bio);
      const blurb = str(rec.blurb) || bio;
      const want = str(rec.want);
      if (!cn || !blurb || !want) return null;
      return {
        cn,
        bio: bio || blurb,
        style: str(rec.style) || "短打",
        boundaries: arr(rec.boundaries),
        tags: arr(rec.tags),
        want,
        onlineHint: str(rec.onlineHint) || "随缘在",
        blurb,
        face: str(rec.face) || "chip",
      };
    })
    .filter((row): row is DraftCard => Boolean(row));
}

function str(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function arr(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}
