import { useEffect, useState } from "react";
import { GUIDANCE_DEFAULTS, loadGuidance, saveGuidance, type Guidance, type GuidanceKey } from "@kernel/guidance";

const labels: Record<GuidanceKey, string> = { global: "全局人格指导", chat: "皮下聊天指导", play: "对戏写作指导", style: "写作文风" };
export function GuidanceFields() {
  const [values, setValues] = useState<Guidance>(GUIDANCE_DEFAULTS);
  const [status, setStatus] = useState("");
  useEffect(() => { void loadGuidance().then(setValues); }, []);
  return <section className="paper-group">
    <h2>人格与写作指导</h2>
    {(Object.keys(labels) as GuidanceKey[]).map(key => <label key={key} className="paper-field">
      <span>{labels[key]}</span>
      <textarea maxLength={4000} value={values[key]} onChange={e => setValues(v => ({ ...v, [key]: e.target.value }))} />
    </label>)}
    <button type="button" onClick={() => { void Promise.all((Object.keys(labels) as GuidanceKey[]).map(k => saveGuidance(k, values[k])))
      .then(() => setStatus("已保存")).catch(() => setStatus("保存失败")); }}>保存指导</button>
    <span role="status">{status}</span>
  </section>;
}