import type { IntroFace } from "@kernel/models";

/** Layout kind is what the page switches on. New looks reuse a kind, or add one here. */
export type FaceLayout =
  | "planet"
  | "letter"
  | "chip"
  | "bubble"
  | "ticket"
  | "quote"
  | "os"
  | "strip"
  | "box"
  | "editorial";

export type FaceSpec = {
  id: string;
  className: string;
  layout: FaceLayout;
  label: string;
};

export const FACE_FALLBACK: FaceSpec = {
  id: "chip",
  className: "f-c",
  layout: "chip",
  label: "芯片",
};

export const FACE_REGISTRY: Record<string, FaceSpec> = {
  berry: { id: "berry", className: "f-berry", layout: "planet", label: "行星" },
  letter: { id: "letter", className: "f-letter", layout: "letter", label: "信" },
  chip: FACE_FALLBACK,
  bubble: { id: "bubble", className: "f-bub", layout: "bubble", label: "气泡" },
  ticket: { id: "ticket", className: "f-tk", layout: "ticket", label: "票" },
  quote: { id: "quote", className: "f-q", layout: "quote", label: "摘句" },
  os: { id: "os", className: "f-os", layout: "os", label: "窗口" },
  strip: { id: "strip", className: "f-strip", layout: "strip", label: "胶片" },
  box: { id: "box", className: "f-box", layout: "box", label: "选框" },
  editorial: { id: "editorial", className: "f-edit", layout: "editorial", label: "编辑" },
};

export const FACE_IDS: IntroFace[] = [
  // 生成时可以选不同 face id
  "berry",
  "letter",
  "chip",
  "bubble",
  "ticket",
  "quote",
  "os",
  "strip",
  "box",
  "editorial",
];

export function resolveFace(face?: string | null): FaceSpec {
  if (!face) return FACE_FALLBACK;
  return FACE_REGISTRY[face] ?? FACE_FALLBACK;
}
