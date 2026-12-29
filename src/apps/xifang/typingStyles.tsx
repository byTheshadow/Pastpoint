import "./compose-polish.css";
import { typingArt } from "./typingArt";
import "./typing-art.css";
import { useState } from "react";
export type TypingStyle = { id: string; name: string; image?: string; motion: "pulse" | "wave" | "still"; art?: string };
export const typingStyles: TypingStyle[] = [
  ...[["cat","小猫打字"],["tape","磁带"],["bird","小鸟啄字"],["mail","信封"],["cup","热气"],["ghost","小幽灵"],["vinyl","唱片"],["ink","墨点"]].map(([id, name]): TypingStyle => ({ id, name, art: id, motion: "still" })),
  { id: "dots", name: "呼吸圆点", motion: "pulse" },
  { id: "wave", name: "起伏短线", motion: "wave" },
  { id: "stars", name: "闪烁星光", motion: "pulse" },
];
type Selection = { selected: string; custom: TypingStyle[] };
const key = "pastpoint.xifang.typingStyles";
export function readTypingStyles(): Selection {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "{}") as Selection;
    const custom = Array.isArray(data.custom) ? data.custom.filter(s => s && typeof s.id === "string" && typeof s.name === "string" && typeof s.image === "string" && s.image.startsWith("data:image/") && ["pulse","wave","still"].includes(s.motion)) : [];
    return { selected: [...typingStyles, ...custom].some(s => s.id === data.selected) ? data.selected : "dots", custom };
  } catch { return { selected: "dots", custom: [] }; }
}
export function TypingIndicator({ style }: { style: TypingStyle }) {
  if (style.art && typingArt[style.art]) return <span className="xf-typing-art" aria-hidden="true">
    <span className="xf-art-inner" dangerouslySetInnerHTML={{ __html: typingArt[style.art] }} />
  </span>;
  return <span className={"xf-type-mark type-" + (style.image ? "image" : style.id) + " motion-" + style.motion} aria-hidden="true">
    {style.image ? <img src={style.image} alt="" /> : [0,1,2].map(i => <i key={i}>{style.id === "stars" ? "✦" : null}</i>)}
  </span>;
}
export function TypingStyleSettings() {
  const [value, setValue] = useState(readTypingStyles);
  const [name, setName] = useState("");
  const [motion, setMotion] = useState<TypingStyle["motion"]>("pulse");
  const [error, setError] = useState("");
  function update(next: Selection) {
    try { localStorage.setItem(key, JSON.stringify(next)); setValue(next); setError(""); }
    catch { setError("保存失败，浏览器存储空间可能不足。"); }
  }
  function upload(file?: File) {
    if (!file) return;
    if (!["image/png","image/jpeg","image/webp","image/gif"].includes(file.type) || file.size > 500000) { setError("请选择不超过 500 KB 的 PNG、JPEG、WebP 或 GIF 图片。"); return; }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      const item: TypingStyle = { id: "custom-" + crypto.randomUUID(), name: name.trim() || file.name, image: reader.result, motion };
      update({ selected: item.id, custom: [...value.custom, item] }); setName("");
    };
    reader.onerror = () => setError("无法读取图片。");
    reader.readAsDataURL(file);
  }
  return <section className="xf-type-settings"><h2>打字指示器</h2>
    <div className="xf-type-picker">
      <div className="xf-type-preview"><TypingIndicator style={[...typingStyles, ...value.custom].find(s => s.id === value.selected) ?? typingStyles[0]} /></div>
      <label>当前样式
        <select value={value.selected} onChange={e => update({ ...value, selected: e.target.value })}>
          {[...typingStyles, ...value.custom].map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
    </div>
    <details className="xf-type-custom">
      <summary>自定义指示器</summary>
      <label>自定义名称<input value={name} onChange={e => setName(e.target.value)} /></label>
      <label>动画<select value={motion} onChange={e => setMotion(e.target.value as TypingStyle["motion"])}>
        <option value="pulse">呼吸</option><option value="wave">起伏</option><option value="still">静止</option>
      </select></label>
      <label>上传替换图片<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e => { upload(e.target.files?.[0]); e.target.value = ""; }} /></label>
      {value.custom.map(s => <button key={s.id} type="button" onClick={() => update({ selected: value.selected === s.id ? "dots" : value.selected, custom: value.custom.filter(c => c.id !== s.id) })}>删除 {s.name}</button>)}
    </details>
    {error ? <p role="alert">{error}</p> : null}
  </section>;
}
