import { loadLlmConfig } from "@apps/settings/config";
import { withResourceLock, type Lease } from "@kernel/resourceLock";
import { createId } from "@kernel/ids";
import type { PostId, SkinId, WriterId } from "@kernel/ids";
import { LlmError, chatCompletions } from "@kernel/llm";
import type { Skin, Writer, YuexiPost } from "@kernel/models";
import { buildFeedTurns, loadWorldbook } from "@kernel/prompt";
import { loadGuidance } from "@kernel/guidance";
import { lastPromptInspection } from "@kernel/promptAssembly";
import { recordPromptUsage } from "@kernel/promptUsage";
import { db } from "@kernel/storage";
import { packSkinFields } from "@kernel/skin";
import { yuexiData } from "./data";

const BATCH = 3;

type Draft = {
  cn: string;
  bio: string;
  style: string;
  skinName: string;
  background: string;
  history: string;
  extra: string;
  title: string;
  premise: string;
  relationWanted: string;
  postStyle: string;
};

export function generateYuexiBatch() {
  return withResourceLock("generate_yuexi_feed", lease => generateYuexiBatchLocked(lease));
}

async function generateYuexiBatchLocked(lease: Lease) {
  const [cfg, world, posts] = await Promise.all([
    loadLlmConfig(),
    loadWorldbook(),
    yuexiData.listPosts(),
  ]);
  const titles = posts.map((row) => row.title).join("、");
  const turns = buildFeedTurns("yuexi-feed", world, "",
    "为约戏广场生成招募。只输出 JSON 数组。每项：cn, bio, style, skinName, background, history, extra, title, premise, relationWanted, postStyle。cn/bio 是写作者本人（应戏的人看不见）。background/history/extra 是皮的镜中我（名字以外的三栏），看人设只展示这个。",
    `生成 ${BATCH} 条互不相同的招募。已有标题：${titles || "无"}。`, await loadGuidance());
  const inspection = lastPromptInspection();
  const text = await chatCompletions(cfg, turns, "yuexi-feed");
  if (inspection) await recordPromptUsage(crypto.randomUUID(), inspection.scene, inspection.worldIds, inspection.memoryIds);
  const drafts = parseDrafts(text).slice(0, BATCH);
  if (drafts.length === 0) throw new LlmError("模型没有给出可用的招募。", "empty");
  const now = Date.now();
  const writes: Parameters<typeof db.atomic>[1] = [];
  for (const [index, card] of drafts.entries()) {
    const writer: Writer = {
      id: createId<WriterId>("wtr"),
      kind: "simulated",
      cn: card.cn,
      bio: card.bio,
      style: card.style,
      boundaries: [],
      onlineHint: "夜里在",
      createdAt: new Date(now + index).toISOString(),
    };
    const skin: Skin = packSkinFields({
      id: createId<SkinId>("skn"),
      writerId: writer.id,
      name: card.skinName,
      background: card.background,
      history: card.history,
      extra: card.extra,
      isMain: true,
    });
    const post: YuexiPost = {
      id: createId<PostId>("pst"),
      writerId: writer.id,
      skinId: skin.id,
      title: card.title,
      premise: card.premise,
      relationWanted: card.relationWanted,
      style: card.postStyle,
      slots: 1,
      filled: false,
      createdAt: new Date(now + index + 1).toISOString(),
    };
    writes.push(
      { store: "kernel_writers", put: writer },
      { store: "kernel_skins", put: skin },
      { store: "yuexi_posts", put: post },
    );
  }
  await db.atomic("kernel", writes, lease);
  await yuexiData.capFeed().catch(error => console.warn("[feed] 约戏裁剪失败", error));
}

function parseDrafts(text: string): Draft[] {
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
      const title = str(rec.title);
      const skinName = str(rec.skinName) || str(rec.name);
      if (!title || !skinName) return null;
      return {
        cn: str(rec.cn) || skinName,
        bio: str(rec.bio) || str(rec.premise),
        style: str(rec.style) || "短打",
        skinName,
        background: str(rec.background) || str(rec.summary) || str(rec.mirror) || str(rec.premise),
        history: str(rec.history),
        extra: str(rec.extra) || str(rec.voice) || "留白",
        title,
        premise: str(rec.premise),
        relationWanted: str(rec.relationWanted) || "初见",
        postStyle: str(rec.postStyle) || str(rec.style) || "段戏",
      };
    })
    .filter((row): row is Draft => Boolean(row));
}

function str(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}
