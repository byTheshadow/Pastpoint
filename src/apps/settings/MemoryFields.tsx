import { useEffect, useState } from "react";
import { DEFAULT_MEMORY_SETTINGS, loadMemorySettings, saveMemorySettings } from "@kernel/memorySettings";

export function MemoryFields() {
  const [settings, setSettings] = useState(DEFAULT_MEMORY_SETTINGS);
  const [status, setStatus] = useState("");
  useEffect(() => { void loadMemorySettings().then(setSettings); }, []);
  return <section className="paper-group">
    <h2>记忆整理</h2>
    <label><input type="checkbox" checked={settings.enabled}
      onChange={e => setSettings(s => ({ ...s, enabled: e.target.checked }))} /> 自动整理</label>
    <label><input type="checkbox" checked={settings.onSceneEnd}
      onChange={e => setSettings(s => ({ ...s, onSceneEnd: e.target.checked }))} /> 开启下一幕时整理</label>
    <label>新增消息阈值 <input type="number" min={4} max={40} value={settings.messageThreshold}
      onChange={e => setSettings(s => ({ ...s, messageThreshold: Math.max(4, Math.min(40, Number(e.target.value) || 4)) }))} /></label>
    <label>时间间隔（小时） <input type="number" min={1} max={720} value={settings.hours}
      onChange={e => setSettings(s => ({ ...s, hours: Math.max(1, Math.min(720, Number(e.target.value) || 1)) }))} /></label>
    <button type="button" onClick={() => { void saveMemorySettings(settings)
      .then(() => setStatus("已保存")).catch(() => setStatus("保存失败")); }}>保存整理设置</button>
    <span role="status">{status}</span>
  </section>;
}