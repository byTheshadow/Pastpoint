import { useEffect, useState } from "react";
import { AppPane } from "@apps/_shared/AppPane";
import { db } from "@kernel/storage";
import { LlmError, listModels } from "@kernel/llm";
import { GlassIcon } from "../../ui/GlassIcon";
import { PaperHeader } from "../../ui/PaperHeader";
import { hasStoredKey, loadLlmConfig, saveLlmConfig } from "./config";

export function SettingsPage() {
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [keySaved, setKeySaved] = useState(false);
  const [model, setModel] = useState("");
  const [saved, setSaved] = useState({ baseUrl: "", model: "" });
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  useEffect(() => {
    void (async () => {
      const cfg = await loadLlmConfig();
      setBaseUrl(cfg.baseUrl);
      setModel(cfg.model);
      setSaved({ baseUrl: cfg.baseUrl, model: cfg.model });
      setKeySaved(await hasStoredKey());
    })();
  }, []);

  const dirty = baseUrl !== saved.baseUrl || model !== saved.model || apiKey.length > 0;

  function note(line: string) {
    setLog((prev) => [line, ...prev].slice(0, 12));
  }

  function revert() {
    setBaseUrl(saved.baseUrl);
    setModel(saved.model);
    setApiKey("");
  }

  async function persistAndList() {
    setBusy(true);
    try {
      await saveLlmConfig({ baseUrl, apiKey, model });
      if (apiKey) {
        setKeySaved(true);
        setApiKey("");
      }
      const cfg = await loadLlmConfig();
      const ids = await listModels({ baseUrl: cfg.baseUrl, apiKey: cfg.apiKey });
      setModels(ids);
      const next = ids.includes(cfg.model) ? cfg.model : (ids[0] ?? cfg.model);
      setModel(next);
      await saveLlmConfig({ model: next });
      setSaved({ baseUrl: cfg.baseUrl, model: next });
      note(`已拉取 ${ids.length} 个模型，当前 ${next}。`);
    } catch (error) {
      note(error instanceof LlmError ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function tryCrossWrite() {
    try {
      await db.put("settings", "xifang_rooms", {
        id: "should_fail",
        kind: "play",
      });
      note("意外成功：隔离失效");
    } catch (error) {
      note(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <AppPane appId="settings">
      <PaperHeader
        title="设置"
        rotate={-8}
        lede={
          <>
            只有你能看到这一页。接口填到 <code>/v1</code>，密钥留在这台浏览器里，保存后不再显示。
          </>
        }
      />
      <section className="paper-group">
        <div className="paper-hd">
          <span className="icw">
            <GlassIcon name="lock" size={56} />
          </span>
          <h2>接口</h2>
        </div>
        <div className="paper-box">
          <label className="paper-row col">
            <span>
              <b>接口地址</b>
              <small>例如 https://api.openai.com/v1</small>
            </span>
            <input
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder="https://api.example.com/v1"
              autoComplete="off"
              aria-label="接口地址"
            />
          </label>
          <label className="paper-row col">
            <span>
              <b>密钥</b>
              <small>{keySaved ? "已保存。留空则不改。" : "不会回显，也不会写进日志。"}</small>
            </span>
            <input
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={keySaved ? "••••••••" : ""}
              autoComplete="off"
              aria-label="密钥"
            />
          </label>
          <label className="paper-row col">
            <span>
              <b>模型</b>
              <small>从 /models 拉取，不手填。</small>
            </span>
            <select
              value={model}
              onChange={(event) => setModel(event.target.value)}
              disabled={models.length === 0 && !model}
              aria-label="模型"
            >
              {model && !models.includes(model) ? <option value={model}>{model}</option> : null}
              {models.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </label>
          <div className="paper-row">
            <span>
              <b>试一次越权写入</b>
              <small>设置仓去写对戏的房间，应当被拦住。</small>
            </span>
            <button type="button" className="pill" onClick={() => void tryCrossWrite()}>
              试一下
            </button>
          </div>
        </div>
      </section>
      <p className="muted">
        站点跑在浏览器里，没有自己的后端。若保存成功却拉不到模型，多半是对方没开放跨域。
      </p>
      <ul className="log">
        {log.map((line, index) => (
          <li key={`${line}-${index}`}>{line}</li>
        ))}
      </ul>
      <div className="paper-save">
        <span>{busy ? "正在拉取模型…" : dirty ? "有未保存的更改" : "保存后拉取模型列表"}</span>
        <button type="button" className="pill" disabled={busy || !dirty} onClick={revert}>
          还原
        </button>
        <button type="button" className="pill pri" disabled={busy || !baseUrl.trim()} onClick={() => void persistAndList()}>
          {busy ? "拉取中…" : "保存并拉取模型"}
        </button>
      </div>
    </AppPane>
  );
}

export default SettingsPage;
