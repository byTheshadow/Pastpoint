import { MemoryFields } from "./MemoryFields";
import { GuidanceFields } from "./GuidanceFields";
import { PromptPreview } from "./PromptPreview";
import { useEffect, useRef, useState } from "react";
import { AppPane } from "@apps/_shared/AppPane";
import { downloadJson, exportPastpoint, importPastpoint, parseDump } from "@kernel/backup";
import { db } from "@kernel/storage";
import { useKernel } from "@kernel/context";
import { eventJournal } from "@kernel/eventJournal";
import { LlmError, listModels } from "@kernel/llm";
import {
  isKeepAlivePlaying,
  loadKeepAlive,
  startKeepAliveAudio,
  stopKeepAliveAudio,
} from "../../pwa/keepalive";
import {
  getInstallPrompt,
  isIosSafari,
  isStandaloneDisplay,
  onInstallPrompt,
  promptInstall,
} from "../../pwa/install";
import { enableSystemNotifications, permissionState, sendTestNotification } from "../../pwa/notify";
import { GlassIcon } from "../../ui/GlassIcon";
import { Bell, Pause, Play } from "../../ui/icons";
import { PaperHeader } from "../../ui/PaperHeader";
import { HOME_SKINS, persistHomeSkin, readHomeSkin, type HomeSkinId } from "@kernel/theme";
import {
  hasStoredKey,
  loadFallbackFields,
  loadGithubFields,
  loadLlmConfig,
  saveFallbackConfig,
  saveGithubFields,
  saveLlmConfig,
} from "./config";

function summarizeModels(ids: string[]) {
  const head = ids.slice(0, 3).join("、");
  const extra = ids.length > 3 ? `…共 ${ids.length} 个` : `（${ids.length}）`;
  return `连通。${ids.length} 个模型：${head}${extra}`;
}

export function SettingsPage() {
  const { bus } = useKernel();
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [keySaved, setKeySaved] = useState(false);
  const [model, setModel] = useState("");
  const [saved, setSaved] = useState({ baseUrl: "", model: "" });
  const [models, setModels] = useState<string[]>([]);
  const [primaryStatus, setPrimaryStatus] = useState("");
  const [fbBase, setFbBase] = useState("");
  const [fbKey, setFbKey] = useState("");
  const [fbModel, setFbModel] = useState("");
  const [fbKeySaved, setFbKeySaved] = useState(false);
  const [fbModels, setFbModels] = useState<string[]>([]);
  const [fbStatus, setFbStatus] = useState("");
  const [gistId, setGistId] = useState("");
  const [gistToken, setGistToken] = useState("");
  const [tokenSaved, setTokenSaved] = useState(false);
  const [keepWanted, setKeepWanted] = useState(false);
  const [keepPlaying, setKeepPlaying] = useState(false);
  const [canInstall, setCanInstall] = useState(false);
  const [iosHint, setIosHint] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [notifyBusy, setNotifyBusy] = useState(false);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("unsupported");
  const [homeSkin, setHomeSkin] = useState<HomeSkinId>(() => readHomeSkin());
  const [busyPrimary, setBusyPrimary] = useState(false);
  const [busyFallback, setBusyFallback] = useState(false);
  const [busySave, setBusySave] = useState(false);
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
      const wanted = await loadKeepAlive();
      setKeepWanted(wanted);
      setKeepPlaying(isKeepAlivePlaying());
      setPerm(permissionState());
      setStandalone(isStandaloneDisplay());
      setIosHint(isIosSafari() && !isStandaloneDisplay());
      setCanInstall(Boolean(getInstallPrompt()));
    })();
    return onInstallPrompt((event) => setCanInstall(Boolean(event)));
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

  async function persistPrimaryFields() {
    await saveLlmConfig({ baseUrl, apiKey, model });
    if (apiKey) {
      setKeySaved(true);
      setApiKey("");
    }
  }

  async function testPrimary() {
    setBusyPrimary(true);
    setPrimaryStatus("");
    try {
      await persistPrimaryFields();
      const cfg = await loadLlmConfig();
      const ids = await listModels({ baseUrl: cfg.baseUrl, apiKey: cfg.apiKey });
      setModels(ids);
      const next = ids.includes(cfg.model) ? cfg.model : (ids[0] ?? cfg.model);
      setModel(next);
      await saveLlmConfig({ model: next });
      setSaved({ baseUrl: cfg.baseUrl, model: next });
      const line = summarizeModels(ids);
      setPrimaryStatus(`${line} 当前 ${next}。`);
      note(line);
    } catch (error) {
      const message = error instanceof LlmError ? error.message : String(error);
      setPrimaryStatus(message);
      note(message);
    } finally {
      setBusyPrimary(false);
    }
  }

  async function savePrimary() {
    setBusySave(true);
    try {
      await persistPrimaryFields();
      const cfg = await loadLlmConfig();
      setSaved({ baseUrl: cfg.baseUrl, model: cfg.model });
      note("已保存地址与模型。点「测试连通性」才会去拉 /models。");
    } finally {
      setBusySave(false);
    }
  }

  async function persistFallback() {
    setBusyFallback(true);
    try {
      await saveFallbackConfig({ baseUrl: fbBase, apiKey: fbKey, model: fbModel });
      if (fbKey) {
        setFbKeySaved(true);
        setFbKey("");
      }
      note("备用接口已记下。生成失败时才会用到。");
    } catch (error) {
      note(error instanceof LlmError ? error.message : String(error));
    } finally {
      setBusyFallback(false);
    }
  }

  async function testFallback() {
    setBusyFallback(true);
    setFbStatus("");
    try {
      await saveFallbackConfig({ baseUrl: fbBase, apiKey: fbKey, model: fbModel });
      if (fbKey) {
        setFbKeySaved(true);
        setFbKey("");
      }
      const cfg = await loadLlmConfig();
      const key = fbKey || cfg.fallback?.apiKey || "";
      const ids = await listModels({ baseUrl: fbBase, apiKey: key });
      setFbModels(ids);
      const next = ids.includes(fbModel) ? fbModel : (ids[0] ?? fbModel);
      setFbModel(next);
      await saveFallbackConfig({ model: next });
      const line = `备用${summarizeModels(ids)} 当前 ${next}。`;
      setFbStatus(line);
      note(line);
    } catch (error) {
      const message = error instanceof LlmError ? error.message : String(error);
      setFbStatus(message);
      note(message);
    } finally {
      setBusyFallback(false);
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

  async function onPlayKeep() {
    try {
      await startKeepAliveAudio();
      setKeepPlaying(true);
      setKeepWanted(true);
      note("保活在播：近超声振荡 + 定时唤醒 Service Worker。不是服务器常驻。");
    } catch (error) {
      note(error instanceof Error ? error.message : String(error));
    }
  }

  async function onPauseKeep() {
    await stopKeepAliveAudio();
    setKeepPlaying(false);
    setKeepWanted(false);
    note("保活已停。");
  }

  async function onAddToHome() {
    const outcome = await promptInstall();
    if (outcome === "unavailable") {
      note("这台浏览器没有弹出「加到桌面」。可从菜单里手动安装，或看 iOS 说明。");
      return;
    }
    note(outcome === "accepted" ? "已交给系统安装。" : "你取消了安装。");
  }

  async function onEnableNotify() {
    setNotifyBusy(true);
    try {
      const result = await enableSystemNotifications();
      setPerm(result.permission);
      note(
        result.warning
          ? result.warning
          : result.subscriptionJson
            ? "通知权限已开。订阅 JSON 只存在本机，没有推送服务器，苹果/FCM 不会因此连上。"
            : "通知权限已开。这台环境没有 PushManager，只能本机弹试验通知。",
      );
    } catch (error) {
      setPerm(permissionState());
      note(error instanceof Error ? error.message : String(error));
    } finally {
      setNotifyBusy(false);
    }
  }

  async function onTestNotify() {
    setNotifyBusy(true);
    try {
      await sendTestNotification();
      note("已请求系统弹出一条试验通知。");
    } catch (error) {
      note(error instanceof Error ? error.message : String(error));
    } finally {
      setNotifyBusy(false);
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

  const busy = busyPrimary || busyFallback || busySave;

  return (
    <AppPane appId="settings">
      <GuidanceFields />
      <PromptPreview />
      <MemoryFields />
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
            <GlassIcon name="half" size={56} />
          </span>
          <h2>外观</h2>
        </div>
        <div className="paper-box">
          <p className="muted">主页默认白蓝。以后会接其他色系，现在只开这一套。</p>
          <div className="paper-row">
            {(Object.values(HOME_SKINS) as { id: HomeSkinId; label: string }[]).map((skin) => (
              <button
                key={skin.id}
                type="button"
                className={homeSkin === skin.id ? "pill pri" : "pill"}
                onClick={() => {
                  setHomeSkin(skin.id);
                  void persistHomeSkin(skin.id);
                }}
              >
                {skin.label}
              </button>
            ))}
          </div>
        </div>
      </section>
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
          <div className="paper-row">
            <span>
              <b>连通性</b>
              <small>{primaryStatus || "GET /v1/models。失败会原样显示原因。"}</small>
            </span>
            <button type="button" className="pill pri" disabled={busyPrimary} onClick={() => void testPrimary()}>
              {busyPrimary ? "正在查询…" : "测试连通性"}
            </button>
          </div>
          <label className="paper-row col">
            <span>
              <b>模型</b>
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
          <div className="paper-row">
            <span>
              <b>连通性</b>
              <small>{fbStatus || "用备用地址和密钥拉 /models。"}</small>
            </span>
            <button type="button" className="pill pri" disabled={busyFallback} onClick={() => void testFallback()}>
              {busyFallback ? "正在查询…" : "测试连通性"}
            </button>
          </div>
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
            <button type="button" className="pill" disabled={busyFallback} onClick={() => void persistFallback()}>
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
            <GlassIcon name="play" size={56} />
          </span>
          <h2>后台保活</h2>
        </div>
        <div className="paper-box">
          <div className="ka-player">
            <div className="ka-cover" aria-hidden="true">
              <svg viewBox="0 0 56 56" width="56" height="56">
                <defs>
                  <linearGradient id="ka-g" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#e8f0ff" />
                    <stop offset="100%" stopColor="#2f6bff" />
                  </linearGradient>
                </defs>
                <rect width="56" height="56" rx="14" fill="url(#ka-g)" />
                <circle cx="28" cy="28" r="11" fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth="1.4" />
                <circle cx="28" cy="28" r="3" fill="#fff" />
              </svg>
            </div>
            <div className="ka-meta">
              <b>夜河·听不见</b>
              <small>过点星</small>
              <div className="ka-bar" data-on={keepPlaying ? "1" : "0"}>
                <i />
              </div>
            </div>
            <div className="ka-transport">
              <span className="ka-dur">∞</span>
              <button
                type="button"
                className="ka-play"
                aria-label={keepPlaying ? "暂停保活" : "播放保活"}
                onClick={() => void (keepPlaying ? onPauseKeep() : onPlayKeep())}
              >
                {keepPlaying ? <Pause size={18} /> : <Play size={18} />}
              </button>
            </div>
          </div>
          <p className="paper-note">
            用人耳几乎听不到的频段把页面留在后台，不是服务器常驻。一些系统仍会杀进程。
            {keepWanted && !keepPlaying ? " 点播放继续保活。" : ""}
          </p>
        </div>
      </section>
      <section className="paper-group">
        <div className="paper-hd">
          <span className="icw">
            <GlassIcon name="bell" size={56} />
          </span>
          <h2>主屏幕与通知</h2>
        </div>
        <div className="paper-box">
          <p className="paper-note">
            安卓 Chrome / 边缘可用系统通知；iOS 须先加到主屏幕，且系统≥16.4。远程推送还要服务端，这一刀先把权限、订阅与本机测试走通。
          </p>
          <div className="paper-row">
            <span>
              <b>加到桌面</b>
              <small>
                {standalone
                  ? "已经在独立窗口里。"
                  : iosHint
                    ? "iOS：分享 → 添加到主屏幕。"
                    : canInstall
                      ? "系统可以弹出安装提示。"
                      : "没有安装提示时，用浏览器菜单「安装应用」。"}
              </small>
            </span>
            {canInstall ? (
              <button type="button" className="pill pri" onClick={() => void onAddToHome()}>
                加到桌面
              </button>
            ) : null}
          </div>
          <div className="paper-row">
            <span>
              <b>系统通知</b>
              <small>
                {perm === "granted"
                  ? "权限已开。订阅只存在本机，没有连上苹果或 FCM。"
                  : perm === "denied"
                    ? "权限被拒，要去系统设置里改。"
                    : perm === "unsupported"
                      ? "这台浏览器没有通知 API。"
                      : "尚未询问权限。"}
              </small>
            </span>
            <button type="button" className="pill pri" disabled={notifyBusy || perm === "unsupported"} onClick={() => void onEnableNotify()}>
              {notifyBusy ? "正在查询…" : "开启系统通知"}
            </button>
          </div>
          <div className="paper-row">
            <span>
              <b>本机试验</b>
              <small>走系统通知栏，不是云端推过来的。</small>
            </span>
            <button type="button" className="pill" disabled={notifyBusy} onClick={() => void onTestNotify()}>
              <Bell size={14} />
              发一条试验通知
            </button>
          </div>
        </div>
      </section>
      <details className="paper-dev">
        <summary>开发检查</summary>
        <div className="paper-box">
          <div className="paper-row">
            <span>
              <b>恢复待处理事件</b>
              <small>重试已达到自动重试上限的事件。</small>
            </span>
            <button type="button" className="pill" onClick={() => void (async () => {
              try {
                await bus.resume(true);
                const remaining = await eventJournal.list();
                note(`仍有 ${remaining.length} 条事件待处理。`);
              } catch { note("事件恢复失败，请稍后重试。"); }
            })()}>重试</button>
          </div>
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
        <span>{busyPrimary ? "正在查询模型…" : dirty ? "有未保存的更改" : "保存后不会自动拉模型"}</span>
        <button type="button" className="pill" disabled={busy || !dirty} onClick={revert}>
          还原
        </button>
        <button type="button" className="pill pri" disabled={busySave || !baseUrl.trim()} onClick={() => void savePrimary()}>
          {busySave ? "正在保存…" : "保存"}
        </button>
      </div>
    </AppPane>
  );
}

export default SettingsPage;
