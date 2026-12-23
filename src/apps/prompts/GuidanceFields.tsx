import { useEffect, useRef, useState } from "react";
import { GUIDANCE_DEFAULTS, loadGuidance, saveGuidanceSet, type Guidance, type GuidanceKey } from "@kernel/guidance";

const fields: Record<GuidanceKey, { label: string; short: string; hint: string; placeholder: string }> = {
  global: { label: "全局人格指导", short: "全局人格", hint: "约定交流时的人格底色与明确边界。", placeholder: "写下你希望始终保留的交流方式…" },
  chat: { label: "皮下聊天指导", short: "皮下聊天", hint: "以写作者本人身份交流，区分创作与现实关系。", placeholder: "写下皮下交流的节奏与偏好…" },
  play: { label: "对戏写作指导", short: "对戏写作", hint: "约定角色视角、剧情推进与戏文表达。", placeholder: "写下你期待的对戏方式…" },
  style: { label: "写作文风", short: "文风偏好", hint: "补充句式、节奏、意象与回避的表达。", placeholder: "写下你喜欢的文风、段落和留白…" },
};
const keys = Object.keys(fields) as GuidanceKey[];
export function GuidanceFields() {
  const [values, setValues] = useState<Guidance>(GUIDANCE_DEFAULTS);
  const [saved, setSaved] = useState<Guidance>(GUIDANCE_DEFAULTS);
  const [active, setActive] = useState<GuidanceKey>("global");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const editor = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    let alive = true;
    void loadGuidance().then(value => {
      if (alive) { setValues(value); setSaved(value); setReady(true); }
    }).catch(() => { if (alive) setStatus("读取失败，请重新打开页面。"); });
    return () => { alive = false; };
  }, []);
  const dirty = keys.some(key => values[key] !== saved[key]);
  function change(value: string) { setValues(v => ({ ...v, [active]: value })); setStatus(""); }
  async function save() {
    setBusy(true);
    try { await saveGuidanceSet(values); setSaved({ ...values }); setStatus("四项指导已保存"); }
    catch { setStatus("保存失败，请重试"); }
    finally { setBusy(false); }
  }
  return <section className="prompt-studio" aria-labelledby="guidance-title">
    <div className="prompt-section-head">
      <h2 id="guidance-title">人格与写作指导</h2>
      <span className="prompt-progress">{keys.filter(k => values[k].trim()).length}/4 已写</span>
    </div>
    <div className="prompt-editor-card">
      <div className="prompt-tabs" role="tablist" aria-label="指导类型">
        {keys.map((key, index) => <button key={key} ref={el => { tabs.current[index] = el; }}
          type="button" role="tab" id={"guidance-tab-" + key} aria-controls="guidance-panel"
          aria-selected={key === active} tabIndex={key === active ? 0 : -1}
          className={key === active ? "is-active" : ""} onClick={() => setActive(key)}
          onKeyDown={event => {
            let next = index;
            if (event.key === "ArrowRight") next = (index + 1) % keys.length;
            else if (event.key === "ArrowLeft") next = (index + keys.length - 1) % keys.length;
            else if (event.key === "Home") next = 0;
            else if (event.key === "End") next = keys.length - 1;
            else return;
            event.preventDefault(); setActive(keys[next]); tabs.current[next]?.focus();
          }}><i className={values[key].trim() ? "is-filled" : ""} />{fields[key].short}</button>)}
      </div>
      <div id="guidance-panel" role="tabpanel" aria-labelledby={"guidance-tab-" + active}>
        <p className="prompt-context"><span>{fields[active].label}</span>{fields[active].hint}</p>
        <label className="prompt-editor-label" htmlFor="guidance-editor">{fields[active].label}</label>
        <textarea ref={editor} id="guidance-editor" className="prompt-textarea" maxLength={4000}
          disabled={!ready || busy} value={values[active]} placeholder={fields[active].placeholder}
          onChange={event => change(event.target.value)} />
      </div>
      <div className="prompt-editor-footer">
        <div><span className="prompt-counter">{values[active].length} / 4000 字符</span>
          <button className="prompt-clear" type="button" disabled={!ready || busy || !values[active]}
            onClick={() => { change(""); editor.current?.focus(); }}>清空当前</button></div>
        <button className="prompt-primary" type="button" disabled={!ready || busy || !dirty} onClick={() => void save()}>
          {busy ? "保存中…" : "保存指导"}</button>
      </div>
      <div className="prompt-save-status" role="status">{status || (ready ? dirty ? "有修改待保存 · 保存全部四项" : "修改后将在后续请求中生效" : "正在读取指导…")}</div>
    </div>
  </section>;
}
