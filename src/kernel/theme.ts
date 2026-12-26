import { db } from "./storage";

export const HOME_SKINS = {
  azure: {
    id: "azure",
    label: "白蓝",
  },
  rose: { id: "rose", label: "玫瑰灰" },
  sage: { id: "sage", label: "白绿" },
  mist: {
    id: "mist",
    label: "白墨",
  },
} as const;

export type HomeSkinId = keyof typeof HOME_SKINS;

export const HOME_SKIN_THEME_COLOR: Record<HomeSkinId, string> = {
  azure: "#f4f7fd",
  mist: "#f3f3f1",
  rose: "#fbf3f5",
  sage: "#f1f6ee",
};
export const DEFAULT_HOME_SKIN: HomeSkinId = "azure";

const LS_KEY = "pastpoint.homeSkin";
const KV_ID = "home_skin";

export function isHomeSkinId(value: string): value is HomeSkinId {
  return Object.prototype.hasOwnProperty.call(HOME_SKINS, value);
}

export function readHomeSkin(): HomeSkinId {
  try {
    const stored = localStorage.getItem(LS_KEY);
    if (stored && isHomeSkinId(stored)) return stored;
  } catch {
    /* private mode */
  }
  return DEFAULT_HOME_SKIN;
}

export function applyHomeSkin(id: HomeSkinId) {
  document.documentElement.dataset.homeSkin = id;
  const meta = document.querySelector('meta[name="theme-color"]');
  const paper = getComputedStyle(document.documentElement).getPropertyValue("--hc-paper").trim();
  meta?.setAttribute("content", paper || HOME_SKIN_THEME_COLOR[id]);
  try {
    localStorage.setItem(LS_KEY, id);
  } catch {
    /* private mode */
  }
}

export async function persistHomeSkin(id: HomeSkinId) {
  applyHomeSkin(id);
  await db.put("settings", "settings_kv", { id: KV_ID, value: id });
}

export async function hydrateHomeSkin() {
  applyHomeSkin(readHomeSkin());
  try {
    const row = await db.get<{ id: string; value: string }>("settings_kv", KV_ID);
    if (row?.value && isHomeSkinId(row.value)) applyHomeSkin(row.value);
  } catch {
    /* store not ready */
  }
}
