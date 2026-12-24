import type { ChatTurn } from "./llm";

export type PromptInspection = {
  scene: string;
  turns: ChatTurn[];
  worldIds: string[];
  memoryIds: string[];
  omittedWorldIds: string[];
  omittedMemoryIds: string[];
  omittedHistoryCount: number;
  trimmedHistoryCharacters: number;
  budgetCharacters: number;
  requiredCharacters: number;
  historyCount: number;
  characters: number;
};

// The latest preview stays in this tab's memory and is never written to storage.
let latest: PromptInspection | undefined;
export function lastPromptInspection() { return latest; }

export function inspectPrompt(scene: string, turns: ChatTurn[], worldIds: string[],
  memoryIds: string[], omittedWorldIds: string[], budget?: {
    omittedMemoryIds?: string[]; omittedHistoryCount?: number; trimmedHistoryCharacters?: number;
    budgetCharacters?: number; requiredCharacters?: number;
  }) {
  latest = {
    scene, turns, worldIds, memoryIds, omittedWorldIds,
    omittedMemoryIds: budget?.omittedMemoryIds ?? [],
    omittedHistoryCount: budget?.omittedHistoryCount ?? 0,
    trimmedHistoryCharacters: budget?.trimmedHistoryCharacters ?? 0,
    budgetCharacters: budget?.budgetCharacters ?? 0,
    requiredCharacters: budget?.requiredCharacters ?? 0,
    historyCount: scene === "play" || scene === "trial" ? Math.max(0, turns.length - 1) : 0,
    characters: turns.reduce((total, turn) => total + turn.content.length, 0),
  };
  return turns;
}
