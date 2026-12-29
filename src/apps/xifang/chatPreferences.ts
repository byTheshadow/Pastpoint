export type ChatPreferences = { avatars: boolean; speakers: boolean; compact: boolean };
const DEFAULTS: ChatPreferences = { avatars: true, speakers: true, compact: false };
const KEY = "pastpoint.xifang.chatDisplay";
export function readChatPreferences(): ChatPreferences {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<ChatPreferences>;
    return {
      avatars: typeof data.avatars === "boolean" ? data.avatars : DEFAULTS.avatars,
      speakers: typeof data.speakers === "boolean" ? data.speakers : DEFAULTS.speakers,
      compact: typeof data.compact === "boolean" ? data.compact : DEFAULTS.compact,
    };
  } catch { return { ...DEFAULTS }; }
}
export function saveChatPreferences(value: ChatPreferences) {
  try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* preferences remain available for this session */ }
}
