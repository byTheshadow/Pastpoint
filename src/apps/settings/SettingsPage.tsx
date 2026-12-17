import { useState } from "react";
import { AppPane } from "@apps/_shared/AppPane";
import { db } from "@kernel/storage";

export function SettingsPage() {
  const [log, setLog] = useState<string[]>([]);

  async function tryCrossWrite() {
    try {
      await db.put("settings", "xifang_rooms", {
        id: "should_fail",
        kind: "play",
      });
      setLog((prev) => [...prev, "意外成功：隔离失效"]);
    } catch (error) {
      setLog((prev) => [
        ...prev,
        error instanceof Error ? error.message : String(error),
      ]);
    }
  }

  async function writeOwn() {
    await db.put("settings", "settings_kv", {
      id: "lastIsolationCheck",
      value: new Date().toISOString(),
    });
    setLog((prev) => [...prev, "已写入 settings_kv.lastIsolationCheck"]);
  }

  return (
    <AppPane appId="settings">
      <p className="lede">API 密钥以后放这里，不进日志。现在先验证仓隔离。</p>
      <div className="actions">
        <button type="button" onClick={() => void writeOwn()}>
          写入本仓
        </button>
        <button type="button" onClick={() => void tryCrossWrite()}>
          尝试改戏房仓（应被拦住）
        </button>
      </div>
      <ul className="log">
        {log.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
    </AppPane>
  );
}

export default SettingsPage;
