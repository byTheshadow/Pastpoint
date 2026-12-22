import { db } from "./storage";

export const HOME_SKINS = {
  azure: {
    id: "azure",
    label: "白蓝",
  },
} as const;

export type HomeSkinId = keyof typeof HOME_SKINS;
export const DEFAULT_HOME_SKIN: HomeSkinId = "azure";

const LS_KEY = "pastpoint.homeSkin";
const KV_ID = "home_skin";

export function isHomeSkinId(value: string): value is HomeSkinId {
  return value in HOME_SKINS;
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
