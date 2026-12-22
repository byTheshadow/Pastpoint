import type { Skin } from "./models";

export const SKIN_PLACEHOLDERS = {
  name: "醒来时，别人会怎么唤它？",
  background: "它从哪一场雾、哪一道岸边走出来？",
  history: "它记得、却不一定对人说的路。",
  extra: "其余的光，留给还没写完的句子。",
} as const;

export function skinBackground(skin: Skin) {
  return (skin.background || skin.summary || "").trim();
}

export function skinHistory(skin: Skin) {
  return (skin.history || "").trim();
}

export function skinExtra(skin: Skin) {
  return (skin.extra || skin.voice || "").trim();
}

/** 看人设 / 模型用的镜中我正文。 */
export function composeMirror(skin: Skin) {
  const parts = [
    skin.mirror?.trim(),
    skinBackground(skin),
    skinHistory(skin),
    skinExtra(skin),
  ].filter((part): part is string => Boolean(part));
  const unique: string[] = [];
  for (const part of parts) {
    if (!unique.includes(part)) unique.push(part);
  }
  return unique.join("\n");
}

export function packSkinFields(input: {
  id: Skin["id"];
  writerId: Skin["writerId"];
  name: string;
  background?: string;
  history?: string;
  extra?: string;
  avatar?: string;
  isMain?: boolean;
}): Skin {
  const background = input.background?.trim() ?? "";
  const history = input.history?.trim() ?? "";
  const extra = input.extra?.trim() ?? "";
  const summary =
    background.replace(/\s+/g, " ").slice(0, 48) || input.name.trim();
  const mirror = [background, history, extra].filter(Boolean).join("\n") || undefined;
  return {
    id: input.id,
    writerId: input.writerId,
    name: input.name.trim(),
    summary,
    voice: extra.slice(0, 80) || "留白",
    isMain: input.isMain ?? false,
    background: background || undefined,
    history: history || undefined,
    extra: extra || undefined,
    mirror,
    avatar: input.avatar || undefined,
  };
}
