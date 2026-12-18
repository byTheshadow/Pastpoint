import type { IntroFace } from "@kernel/models";

/** Layout kind is what the page switches on. New looks reuse a kind, or add one here. */
export type FaceLayout = "planet" | "letter" | "chip" | "bubble" | "ticket" | "quote";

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
};

export const FACE_IDS: IntroFace[] = ["berry", "letter", "chip", "bubble", "ticket", "quote"];

export function resolveFace(face?: string | null): FaceSpec {
  if (!face) return FACE_FALLBACK;
  return FACE_REGISTRY[face] ?? FACE_FALLBACK;
}
