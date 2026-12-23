import { db } from "./storage";

export const GUIDANCE_DEFAULTS = {
  global: "保持写作者人格一致，依据已有经历交流，尊重明确边界。",
  chat: "以写作者本人身份自然交流，区分创作经历与现实关系。",
  play: "只写当前角色能够知道的事情，保持剧情连续。",
  style: "",
};
export type GuidanceKey = keyof typeof GUIDANCE_DEFAULTS;
export type Guidance = Record<GuidanceKey, string>;
export async function loadGuidance(): Promise<Guidance> {
  const result = { ...GUIDANCE_DEFAULTS };
  await Promise.all((Object.keys(result) as GuidanceKey[]).map(async key => {
    const row = await db.get<{ value: string }>("settings_kv", "guidance_" + key);
    if (row) result[key] = row.value;
  }));
  return result;
}
export function saveGuidance(key: GuidanceKey, value: string) {
  return db.put("settings", "settings_kv", { id: "guidance_" + key, value: value.slice(0, 4000) });
}

export function saveGuidanceSet(values: Guidance) {
  return db.atomic("settings", (Object.keys(GUIDANCE_DEFAULTS) as GuidanceKey[]).map(key => ({
    store: "settings_kv" as const,
    put: { id: "guidance_" + key, value: values[key].slice(0, 4000) },
  })));
}
