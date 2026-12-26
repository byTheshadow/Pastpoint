import { db } from "./storage";
export type LlmEndpoint = { baseUrl: string; apiKey: string; model: string };
export type LlmConfig = LlmEndpoint & { fallback?: LlmEndpoint | null };
export type ChatTurn = { role: "system" | "user" | "assistant"; content: string };
export type RequestOptions = { signal?: AbortSignal; timeoutMs?: number };

export class LlmError extends Error {
  constructor(message: string, readonly kind: "config" | "cors" | "http" | "empty" | "timeout" | "cancelled" | "context",
    readonly status?: number) { super(message); this.name = "LlmError"; }
}

export function normalizeBaseUrl(raw: string) { return raw.trim().replace(/\/+$/, ""); }
function headers(apiKey: string): HeadersInit {
  return { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" };
}

async function logCall(area: string, model: string, started: number, status: string,
  usage?: { prompt_tokens?: number; completion_tokens?: number }) {
  try {
    await db.put("kernel", "kernel_meta", {
      id: "llm_call_" + crypto.randomUUID(), area, model: model.slice(0, 120),
      at: new Date(started).toISOString(), durationMs: Date.now() - started, status,
      inputTokens: usage?.prompt_tokens, outputTokens: usage?.completion_tokens,
    });
  } catch { /* Logging must not prevent generation. */ }
}

async function withDeadline<T>(options: RequestOptions, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const cancel = () => controller.abort();
  if (options.signal?.aborted) cancel();
  else options.signal?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, options.timeoutMs ?? 90000);
  try { return await run(controller.signal); }
  catch (error) {
    if (controller.signal.aborted) throw new LlmError(
      timedOut ? "请求超时，请稍后重试。" : "已取消生成。", timedOut ? "timeout" : "cancelled");
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", cancel);
  }
}

export async function listModels(config: Pick<LlmConfig, "baseUrl" | "apiKey">) {
  const base = normalizeBaseUrl(config.baseUrl);
  if (!base || !config.apiKey) throw new LlmError("先填接口地址和密钥。", "config");
  return withDeadline({ timeoutMs: 30000 }, async signal => {
    let res: Response;
    try { res = await fetch(base + "/models", { headers: headers(config.apiKey), signal }); }
    catch (error) {
      if (signal.aborted) throw error;
      throw new LlmError("请求失败，请检查地址、网络与跨域设置。", "cors");
    }
    if (!res.ok) throw new LlmError("拉取模型失败：" + res.status, "http", res.status);
    const json = await res.json() as { data?: { id: string }[]; models?: { id: string }[] };
    const ids = [...new Set((json.data ?? json.models ?? []).map(row => row.id).filter(Boolean))].sort();
    if (!ids.length) throw new LlmError("接口没有返回可用模型。", "empty");
    return ids;
  });
}

/** Recognize provider context-limit errors without exposing response bodies. */
export function isContextLimitError(status: number, body: string) {
  if (![400, 413, 422].includes(status)) return false;
  return /context_length_exceeded|context_window_exceeded|maximum context length|context window (?:is |was )?exceeded|exceeds? (?:the )?(?:maximum |model.s )?context (?:length|window)|too many (?:input |prompt )?tokens|prompt (?:is )?too long|上下文.{0,12}(?:超限|超过|过长)/i.test(body);
}
async function chatOnce(endpoint: LlmEndpoint, messages: ChatTurn[], area: string, options: RequestOptions) {
  const base = normalizeBaseUrl(endpoint.baseUrl);
  if (!base || !endpoint.apiKey || !endpoint.model) throw new LlmError("先在设置里选好地址、密钥和模型。", "config");
  const started = Date.now();
  try {
    const json = await withDeadline(options, async signal => {
      let res: Response;
      try {
        res = await fetch(base + "/chat/completions", {
          method: "POST", headers: headers(endpoint.apiKey), signal,
          body: JSON.stringify({ model: endpoint.model, messages, temperature: 0.8 }),
        });
      } catch (error) {
        if (signal.aborted) throw error;
        throw new LlmError("请求失败，请检查网络与跨域设置。", "cors");
      }
      if (!res.ok) {
        if ([400, 413, 422].includes(res.status)) {
          const body = await res.text().catch(() => "");
          if (isContextLimitError(res.status, body)) {
            throw new LlmError("模型上下文容量不足。身份与指导词已完整保留，请精简内容或选择支持更长上下文的模型后重试。", "context", res.status);
          }
        }
        throw new LlmError("生成失败：" + res.status, "http", res.status);
      }
      return await res.json() as {
        choices?: { message?: { content?: string | null } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
    });
    const text = json.choices?.[0]?.message?.content?.trim();
    if (!text) throw new LlmError("模型没有返回正文。", "empty");
    await logCall(area, endpoint.model, started, "ok", json.usage);
    return text;
  } catch (error) {
    await logCall(area, endpoint.model, started, error instanceof LlmError ? error.kind + (error.status ?? "") : "invalid_response");
    throw error;
  }
}

export async function chatCompletions(config: LlmConfig, messages: ChatTurn[], area = "generation", options: RequestOptions = {}) {
  const started = Date.now();
  try { return await chatOnce(config, messages, area, options); }
  catch (error) {
    const fb = config.fallback;
    // Avoid resending on cancellation, timeout or ambiguous network failure.
    if (options.signal?.aborted || !(error instanceof LlmError) || error.kind !== "http" ||
      ![429, 502, 503, 504].includes(error.status ?? 0) || !fb ||
      !normalizeBaseUrl(fb.baseUrl) || !fb.apiKey || !fb.model) throw error;
    const remaining = (options.timeoutMs ?? 90000) - (Date.now() - started);
    if (remaining <= 0) throw new LlmError("请求超时，请稍后重试。", "timeout");
    return chatOnce(fb, messages, area, { ...options, timeoutMs: remaining });
  }
}
