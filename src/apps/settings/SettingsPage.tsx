import { useEffect, useRef, useState } from "react";
import { AppPane } from "@apps/_shared/AppPane";
import { downloadJson, exportPastpoint, importPastpoint, parseDump } from "@kernel/backup";
import { db } from "@kernel/storage";
import { LlmError, listModels } from "@kernel/llm";
import { applyKeepAlive } from "../../pwa/keepalive";
import { GlassIcon } from "../../ui/GlassIcon";
import { PaperHeader } from "../../ui/PaperHeader";
import {
  hasStoredKey,
  loadFallbackFields,
  loadGithubFields,
  loadKeepAlive,
  loadLlmConfig,
  saveFallbackConfig,
  saveGithubFields,
  saveKeepAlive,
  saveLlmConfig,
} from "./config";

export function SettingsPage() {
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [keySaved, setKeySaved] = useState(false);
  const [model, setModel] = useState("");
  const [saved, setSaved] = useState({ baseUrl: "", model: "" });
  const [models, setModels] = useState<string[]>([]);
  const [fbBase, setFbBase] = useState("");
  const [fbKey, setFbKey] = useState("");
  const [fbModel, setFbModel] = useState("");
  const [fbKeySaved, setFbKeySaved] = useState(false);
  const [fbModels, setFbModels] = useState<string[]>([]);
  const [gistId, setGistId] = useState("");
  const [gistToken, setGistToken] = useState("");
  const [tokenSaved, setTokenSaved] = useState(false);
  const [keepAlive, setKeepAlive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void (async () => {
      const cfg = await loadLlmConfig();
      setBaseUrl(cfg.baseUrl);
      setModel(cfg.model);
      setSaved({ baseUrl: cfg.baseUrl, model: cfg.model });
      setKeySaved(await hasStoredKey());
      const fb = await loadFallbackFields();
      setFbBase(fb.baseUrl);
      setFbModel(fb.model);
      setFbKeySaved(fb.keySaved);
      const gh = await loadGithubFields();
      setGistId(gh.gistId);
      setTokenSaved(gh.tokenSaved);
      setKeepAlive(await loadKeepAlive());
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

  async function persistFallback() {
    setBusy(true);
    try {
      await saveFallbackConfig({ baseUrl: fbBase, apiKey: fbKey, model: fbModel });
      if (fbKey) {
        setFbKeySaved(true);
        setFbKey("");
      }
      if (fbBase.trim() && (fbKey || fbKeySaved)) {
        const cfg = await loadLlmConfig();
        const key = fbKey || cfg.fallback?.apiKey || "";
        const ids = await listModels({ baseUrl: fbBase, apiKey: key });
        setFbModels(ids);
        const next = ids.includes(fbModel) ? fbModel : (ids[0] ?? fbModel);
        setFbModel(next);
        await saveFallbackConfig({ model: next });
        note(`备用接口已保存，拉到 ${ids.length} 个模型。`);
      } else {
        note("备用接口已记下。生成失败时才会用到。");
      }
    } catch (error) {
      note(error instanceof LlmError ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function onExport() {
    const dump = await exportPastpoint();
    downloadJson(`pastpoint-${dump.exportedAt.slice(0, 10)}.json`, dump);
    note("已下载本机备份。文件里含密钥，不要发到网上。");
  }

  async function onImportFile(file: File, mode: "replace" | "merge") {
    const ok =
      mode === "replace"
        ? window.confirm("导入会覆盖本机同名仓里的数据。确定？")
        : window.confirm("导入会合并进本机数据（同 id 覆盖）。确定？");
    if (!ok) return;
    try {
      const dump = parseDump(JSON.parse(await file.text()));
      await importPastpoint(dump, mode);
      note(mode === "replace" ? "已用备份替换本机仓。" : "已合并备份。");
    } catch (error) {
      note(error instanceof Error ? error.message : String(error));
    }
  }

  async function onGithubBackup() {
    await saveGithubFields({ gistId, token: gistToken });
    if (gistToken) {
      setTokenSaved(true);
      setGistToken("");
    }
    const dump = await exportPastpoint();
    downloadJson(`pastpoint-github-${dump.exportedAt.slice(0, 10)}.json`, dump);
    note(
      "已下载备份文件。浏览器不能安全直连 GitHub Gist（跨域），不会假装已经传到云端。把这份 JSON 自行贴进 Gist。",
    );
  }

  async function toggleKeep(next: boolean) {
    setKeepAlive(next);
    await saveKeepAlive(next);
    await applyKeepAlive();
    note(next ? "保活已开：只在这台浏览器里定时唤醒 Service Worker。" : "保活已关。");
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
        </div>
      </section>
      <section className="paper-group">
        <div className="paper-hd">
          <span className="icw">
            <GlassIcon name="half" size={56} />
          </span>
          <h2>备用接口</h2>
        </div>
        <div className="paper-box">
          <p className="paper-note">主接口失败时，生成会改走这一组。密钥同样只留在本机。</p>
          <label className="paper-row col">
            <span>
              <b>备用地址</b>
            </span>
            <input
              value={fbBase}
              onChange={(event) => setFbBase(event.target.value)}
              placeholder="https://api.example.com/v1"
              autoComplete="off"
              aria-label="备用接口地址"
            />
          </label>
          <label className="paper-row col">
            <span>
              <b>备用密钥</b>
              <small>{fbKeySaved ? "已保存。留空则不改。" : "不会写进日志。"}</small>
            </span>
            <input
              type="password"
              value={fbKey}
              onChange={(event) => setFbKey(event.target.value)}
              placeholder={fbKeySaved ? "••••••••" : ""}
              autoComplete="off"
              aria-label="备用密钥"
            />
          </label>
          <label className="paper-row col">
            <span>
              <b>备用模型</b>
            </span>
            <select
              value={fbModel}
              onChange={(event) => setFbModel(event.target.value)}
              aria-label="备用模型"
            >
              {fbModel && !fbModels.includes(fbModel) ? <option value={fbModel}>{fbModel}</option> : null}
              {fbModels.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </label>
          <div className="paper-row">
            <span>
              <b>记下备用</b>
              <small>不必每次改主接口。</small>
            </span>
            <button type="button" className="pill" disabled={busy} onClick={() => void persistFallback()}>
              保存备用
            </button>
          </div>
        </div>
      </section>
      <section className="paper-group">
        <div className="paper-hd">
          <span className="icw">
            <GlassIcon name="file" size={56} />
          </span>
          <h2>数据导入导出</h2>
        </div>
        <div className="paper-box">
          <div className="paper-row">
            <span>
              <b>导出本机仓</b>
              <small>IndexedDB 里过点星拥有的全部 store，不下传到服务器。</small>
            </span>
            <button type="button" className="pill" onClick={() => void onExport()}>
              下载 JSON
            </button>
          </div>
          <div className="paper-row">
            <span>
              <b>导入</b>
              <small>替换会清空对应仓再写入；合并按 id 覆盖。</small>
            </span>
            <div className="paper-row-actions">
              <button type="button" className="pill" onClick={() => fileRef.current?.click()}>
                选择文件
              </button>
            </div>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              const mode = window.confirm("确定用替换？取消则改为合并。") ? "replace" : "merge";
              void onImportFile(file, mode);
            }}
          />
        </div>
      </section>
      <section className="paper-group">
        <div className="paper-hd">
          <span className="icw">
            <GlassIcon name="bell" size={56} />
          </span>
          <h2>GitHub 备份</h2>
        </div>
        <div className="paper-box">
          <p className="paper-note">
            这是本机备份入口。Gist 地址和令牌可以记下，但浏览器直连 GitHub 会被 CORS 拦住，所以不会假装上传成功。
          </p>
          <label className="paper-row col">
            <span>
              <b>Gist id（可选）</b>
            </span>
            <input
              value={gistId}
              onChange={(event) => setGistId(event.target.value)}
              placeholder="只存在本机，不会替你提交"
              autoComplete="off"
              aria-label="Gist id"
            />
          </label>
          <label className="paper-row col">
            <span>
              <b>Token（可选）</b>
              <small>{tokenSaved ? "已保存。留空则不改。" : "不会回显。"}</small>
            </span>
            <input
              type="password"
              value={gistToken}
              onChange={(event) => setGistToken(event.target.value)}
              placeholder={tokenSaved ? "••••••••" : ""}
              autoComplete="off"
              aria-label="GitHub token"
            />
          </label>
          <div className="paper-row">
            <span>
              <b>下载备份文件</b>
              <small>自行放到 Gist。这就是备份。</small>
            </span>
            <button type="button" className="pill pri" onClick={() => void onGithubBackup()}>
              下载并说明
            </button>
          </div>
        </div>
      </section>
      <section className="paper-group">
        <div className="paper-hd">
          <span className="icw">
            <GlassIcon name="half" size={56} />
          </span>
          <h2>后台保活</h2>
        </div>
        <div className="paper-box">
          <div className="paper-row">
            <span>
              <b>减少休眠</b>
              <small>只在浏览器侧定时 ping Service Worker，不是服务器常驻。</small>
            </span>
            <button
              type="button"
              className={keepAlive ? "sw on" : "sw"}
              role="switch"
              aria-checked={keepAlive}
              onClick={() => void toggleKeep(!keepAlive)}
            >
              <i />
            </button>
          </div>
        </div>
      </section>
      <details className="paper-dev">
        <summary>开发检查</summary>
        <div className="paper-box">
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
      </details>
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
