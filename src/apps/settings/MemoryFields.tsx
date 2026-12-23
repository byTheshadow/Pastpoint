import { useEffect, useState } from "react";
import { DEFAULT_MEMORY_SETTINGS, loadMemorySettings, saveMemorySettings } from "@kernel/memorySettings";

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <label className="paper-switch">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={label}
      />
      <span className="paper-switch-track" aria-hidden="true" />
    </label>
  );
}

function Stepper({
  value,
  min,
  max,
  step,
  unit,
  ariaLabel,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  ariaLabel: string;
  onChange: (next: number) => void;
}) {
  return (
    <div className="paper-stepper" role="group" aria-label={ariaLabel}>
      <button
        type="button"
        className="paper-step-btn"
        aria-label="减少"
        disabled={value <= min}
        onClick={() => onChange(clamp(value - step, min, max))}
      >
        −
      </button>
      <span className="paper-step-val">
        {value}
        <small>{unit}</small>
      </span>
      <button
        type="button"
        className="paper-step-btn"
        aria-label="增加"
        disabled={value >= max}
        onClick={() => onChange(clamp(value + step, min, max))}
      >
        +
      </button>
    </div>
  );
}

export function MemoryFields() {
  const [settings, setSettings] = useState(DEFAULT_MEMORY_SETTINGS);
  const [status, setStatus] = useState("");

  useEffect(() => {
    void loadMemorySettings().then(setSettings);
  }, []);

  return (
    <section className="paper-group paper-mist-wrap">
      <div className="paper-mist-head">
        <h2 className="paper-mist-title">记忆整理节奏</h2>
        <button
          type="button"
          className="pill"
          onClick={() => {
            void saveMemorySettings(settings)
              .then(() => setStatus("已保存"))
              .catch(() => setStatus("保存失败"));
          }}
        >
          保存整理设置
        </button>
      </div>
      <div className="paper-mist">
        <div className="paper-mist-row">
          <div>
            <b>自动整理</b>
            <small>对话累积后自动抽提重要记忆</small>
          </div>
          <Switch
            label="自动整理"
            checked={settings.enabled}
            onChange={(enabled) => setSettings((s) => ({ ...s, enabled }))}
          />
        </div>
        <div className="paper-mist-row">
          <div>
            <b>开启下一幕时整理</b>
            <small>换场前先将当前一幕沉淀归档</small>
          </div>
          <Switch
            label="开启下一幕时整理"
            checked={settings.onSceneEnd}
            onChange={(onSceneEnd) => setSettings((s) => ({ ...s, onSceneEnd }))}
          />
        </div>
        <div className="paper-mist-row">
          <div>
            <b>新增消息阈值</b>
            <small>触发自动整理的对话条数</small>
          </div>
          <Stepper
            value={settings.messageThreshold}
            min={4}
            max={40}
            step={1}
            unit="条"
            ariaLabel="新增消息阈值"
            onChange={(messageThreshold) => setSettings((s) => ({ ...s, messageThreshold }))}
          />
        </div>
        <div className="paper-mist-row">
          <div>
            <b>时间间隔</b>
            <small>两次整理的最小间隔时长</small>
          </div>
          <Stepper
            value={settings.hours}
            min={1}
            max={720}
            step={1}
            unit="小时"
            ariaLabel="时间间隔（小时）"
            onChange={(hours) => setSettings((s) => ({ ...s, hours }))}
          />
        </div>
      </div>
      <p className="paper-mist-status" role="status">
        {status}
      </p>
    </section>
  );
}
