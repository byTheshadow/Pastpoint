import { db } from "./storage";
export type LlmEndpoint = {
  baseUrl: string;
  apiKey: string;
  model: string;
};

export type LlmConfig = LlmEndpoint & {
  fallback?: LlmEndpoint | null;
};

export class LlmError extends Error {
  constructor(
    message: string,
    readonly kind: "config" | "cors" | "http" | "empty",
  ) {
    super(message);
    this.name = "LlmError";
  }
}

export function normalizeBaseUrl(raw: string) {
  return raw.trim().replace(/\/+$/, "");
}

function headers(apiKey: string): HeadersInit {
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };
}

async function readHttpError(res: Response) {
  const text = await res.text();
  const clipped = text.replace(/sk-[a-zA-Z0-9]+/g, "[key]").slice(0, 180);
  return clipped || res.statusText;
}

export async function listModels(config: Pick<LlmConfig, "baseUrl" | "apiKey">) {
  const base = normalizeBaseUrl(config.baseUrl);
  if (!base || !config.apiKey) {
    throw new LlmError("先填接口地址和密钥。", "config");
  }
  let res: Response;
  try {
    res = await fetch(`${base}/models`, {
      headers: headers(config.apiKey),
    });
  } catch {
    throw new LlmError(
      "请求没发出去。浏览器直连需要对方允许跨域；可换带 CORS 的中转，地址填到 /v1。",
      "cors",
    );
  }
  if (!res.ok) {
    throw new LlmError(`拉取模型失败：${res.status} ${await readHttpError(res)}`, "http");
  }
  const json = (await res.json()) as { data?: { id: string }[]; models?: { id: string }[] };
  const rows = json.data ?? json.models ?? [];
  const ids = [...new Set(rows.map((row) => row.id).filter(Boolean))].sort();
  if (ids.length === 0) {
    throw new LlmError("接口没有返回可用模型。", "empty");
  }
  return ids;
}

export type ChatTurn = { role: "system" | "user" | "assistant"; content: string };

async function chatOnce(endpoint: LlmEndpoint, messages: ChatTurn[], area: string) {
  const base = normalizeBaseUrl(endpoint.baseUrl);
  if (!base || !endpoint.apiKey || !endpoint.model) {
    throw new LlmError("先在设置里选好地址、密钥和模型。", "config");
  }
  const started = Date.now();
  let res: Response;
  try {
    res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: headers(endpoint.apiKey),
      body: JSON.stringify({
        model: endpoint.model,
        messages,
        temperature: 0.8,
      }),
    });
  } catch {
    await logCall(area, endpoint.model, started, "network");
    throw new LlmError(
      "生成请求被浏览器拦住了（多半是跨域）。换允许 CORS 的兼容接口。",
      "cors",
    );
  }
  if (!res.ok) {
    await logCall(area, endpoint.model, started, "http_" + res.status);
    throw new LlmError(`生成失败：${res.status} ${await readHttpError(res)}`, "http");
  }
  const json = (await res.json()) as {
    choices?: { message?: { content?: string | null } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  await logCall(area, endpoint.model, started, "ok", json.usage);
  const text = json.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new LlmError("模型没有返回正文。", "empty");
  }
  return text;
}

function fallbackReady(config: LlmConfig) {
  const fb = config.fallback;
  return Boolean(fb && normalizeBaseUrl(fb.baseUrl) && fb.apiKey && fb.model);
}

export async function chatCompletions(config: LlmConfig, messages: ChatTurn[], area = "generation") {
  try {
    return await chatOnce(config, messages, area);
  } catch (error) {
    if (!fallbackReady(config) || !config.fallback) throw error;
    return await chatOnce(config.fallback, messages, area);
  }
}

async function logCall(area: string, model: string, started: number, status: string,
  usage?: { prompt_tokens?: number; completion_tokens?: number }) {
  try {
    await db.put("kernel", "kernel_meta", {
      id: "llm_call_" + crypto.randomUUID(), area, model: model.slice(0, 120),
      at: new Date(started).toISOString(), durationMs: Date.now() - started, status,
      inputTokens: usage?.prompt_tokens, outputTokens: usage?.completion_tokens,
    });
  } catch { /* Logging must not prevent a reply. */ }
}