export type LlmConfig = {
  baseUrl: string;
  apiKey: string;
  model: string;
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

export async function chatCompletions(config: LlmConfig, messages: ChatTurn[]) {
  const base = normalizeBaseUrl(config.baseUrl);
  if (!base || !config.apiKey || !config.model) {
    throw new LlmError("先在设置里选好地址、密钥和模型。", "config");
  }
  let res: Response;
  try {
    res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: headers(config.apiKey),
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature: 0.8,
      }),
    });
  } catch {
    throw new LlmError(
      "生成请求被浏览器拦住了（多半是跨域）。换允许 CORS 的兼容接口。",
      "cors",
    );
  }
  if (!res.ok) {
    throw new LlmError(`生成失败：${res.status} ${await readHttpError(res)}`, "http");
  }
  const json = (await res.json()) as {
    choices?: { message?: { content?: string | null } }[];
  };
  const text = json.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new LlmError("模型没有返回正文。", "empty");
  }
  return text;
}
