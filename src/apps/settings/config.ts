import { db } from "@kernel/storage";
import type { LlmConfig, LlmEndpoint } from "@kernel/llm";

const IDS = {
  base: "api_base",
  key: "api_key",
  model: "api_model",
  fbBase: "fb_api_base",
  fbKey: "fb_api_key",
  fbModel: "fb_api_model",
  gistToken: "gh_gist_token",
  gistId: "gh_gist_id",
  keepAlive: "keep_alive",
  pushSub: "push_subscription",
  homeSkin: "home_skin",
} as const;

type Row = { id: string; value: string };

async function get(id: string) {
  const row = await db.get<Row>("settings_kv", id);
  return row?.value ?? "";
}

async function set(id: string, value: string) {
  await db.put("settings", "settings_kv", { id, value });
}

function endpoint(baseUrl: string, apiKey: string, model: string): LlmEndpoint {
  return { baseUrl, apiKey, model };
}

export async function loadLlmConfig(): Promise<LlmConfig> {
  const [baseUrl, apiKey, model, fbBase, fbKey, fbModel] = await Promise.all([
    get(IDS.base),
    get(IDS.key),
    get(IDS.model),
    get(IDS.fbBase),
    get(IDS.fbKey),
    get(IDS.fbModel),
  ]);
  const fallback =
    fbBase.trim() && fbKey && fbModel.trim()
      ? endpoint(fbBase, fbKey, fbModel)
      : null;
  return { ...endpoint(baseUrl, apiKey, model), fallback };
}

export async function saveLlmConfig(partial: {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}) {
  if (partial.baseUrl !== undefined) await set(IDS.base, partial.baseUrl.trim());
  if (partial.apiKey !== undefined && partial.apiKey.length > 0) await set(IDS.key, partial.apiKey);
  if (partial.model !== undefined) await set(IDS.model, partial.model);
}

export async function saveFallbackConfig(partial: {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}) {
  if (partial.baseUrl !== undefined) await set(IDS.fbBase, partial.baseUrl.trim());
  if (partial.apiKey !== undefined && partial.apiKey.length > 0) await set(IDS.fbKey, partial.apiKey);
  if (partial.model !== undefined) await set(IDS.fbModel, partial.model);
}

export async function loadFallbackFields() {
  const [baseUrl, model] = await Promise.all([get(IDS.fbBase), get(IDS.fbModel)]);
  return { baseUrl, model, keySaved: (await get(IDS.fbKey)).length > 0 };
}

export async function hasStoredKey() {
  return (await get(IDS.key)).length > 0;
}

export async function loadGithubFields() {
  return {
    gistId: await get(IDS.gistId),
    tokenSaved: (await get(IDS.gistToken)).length > 0,
  };
}

export async function saveGithubFields(partial: { gistId?: string; token?: string }) {
  if (partial.gistId !== undefined) await set(IDS.gistId, partial.gistId.trim());
  if (partial.token !== undefined && partial.token.length > 0) await set(IDS.gistToken, partial.token);
}

export async function loadKeepAlive() {
  return (await get(IDS.keepAlive)) === "1";
}

export async function saveKeepAlive(on: boolean) {
  await set(IDS.keepAlive, on ? "1" : "0");
}

export async function savePushSubscription(json: string) {
  await set(IDS.pushSub, json);
}

export async function loadPushSubscription() {
  return get(IDS.pushSub);
}
