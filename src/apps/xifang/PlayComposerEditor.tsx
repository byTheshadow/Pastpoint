import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { serializePlayParts, type PlayPart } from "./messageFormat";
import "./play-composer.css";

type Block = PlayPart & { id: number };
export type PlayComposerHandle = { insertSms: () => void };

function Field({ block, label, placeholder, onChange, onFocus }: {
  block: Block; label: string; placeholder: string;
  onChange: (text: string) => void; onFocus: (field: HTMLTextAreaElement) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) { el.style.height = "auto"; el.style.height = Math.max(26, el.scrollHeight) + "px"; }
  }, [block.text]);
  return <textarea ref={ref} rows={1} className="xf-block-field" aria-label={label}
    placeholder={placeholder} value={block.text} onChange={e => onChange(e.target.value)}
    onFocus={e => onFocus(e.currentTarget)} />;
}

export function PlayComposerEditor({ editorRef, mine, other, ooc, onChange }: {
  editorRef: Ref<PlayComposerHandle>; mine: string; other: string; ooc: boolean;
  onChange: (body: string) => void;
}) {
  const sequence = useRef(1);
  const [blocks, setBlocks] = useState<Block[]>([{ id: 0, type: "text", text: "" }]);
  const focused = useRef<{ id: number; field: HTMLTextAreaElement } | null>(null);
  const pendingFocus = useRef<{ id: number; offset: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  function nextId() { return sequence.current++; }
  function update(next: Block[]) {
    setBlocks(next);
    onChange(serializePlayParts(next));
  }
  useLayoutEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    const el = root.current?.querySelector<HTMLTextAreaElement>('[data-block-id="' + target.id + '"] textarea');
    if (el) { el.focus(); el.setSelectionRange(target.offset, target.offset); }
    pendingFocus.current = null;
  }, [blocks]);

  function insertSms() {
    if (ooc) return;
    const active = focused.current;
    const index = active ? blocks.findIndex(b => b.id === active.id) : -1;
    const next = [...blocks];
    const smsId = nextId();
    if (index >= 0 && next[index].type === "text" && active) {
      const block = next[index];
      const start = active.field.selectionStart;
      const end = active.field.selectionEnd;
      const selected = block.text.slice(start, end);
      const tailId = nextId();
      next.splice(index, 1, { ...block, text: block.text.slice(0, start) },
        { id: smsId, type: "sms", text: selected }, { id: tailId, type: "text", text: block.text.slice(end) });
      pendingFocus.current = { id: smsId, offset: selected.length };
    } else {
      const at = index >= 0 ? index + 1 : next.length;
      const tailId = nextId();
      next.splice(at, 0, { id: smsId, type: "sms", text: "" }, { id: tailId, type: "text", text: "" });
      pendingFocus.current = { id: smsId, offset: 0 };
    }
    update(next);
  }
  useImperativeHandle(editorRef, () => ({ insertSms }));
  function remove(id: number) {
    const index = blocks.findIndex(b => b.id === id);
    const next = blocks.filter(b => b.id !== id);
    // Merge adjacent prose fields after removing a card.
    if (index > 0 && next[index - 1]?.type === "text" && next[index]?.type === "text") {
      const left = next[index - 1], right = next[index];
      pendingFocus.current = { id: left.id, offset: left.text.length };
      next.splice(index - 1, 2, { ...left, text: left.text + right.text });
    } else if (next.length) {
      const target = next[Math.max(0, index - 1)];
      pendingFocus.current = { id: target.id, offset: target.text.length };
    }
    update(next.length ? next : [{ id: nextId(), type: "text", text: "" }]);
  }
  function continueAfter(index: number) {
    const after = blocks[index + 1];
    if (after?.type === "text") {
      const el = root.current?.querySelector<HTMLTextAreaElement>('[data-block-id="' + after.id + '"] textarea');
      el?.focus(); el?.setSelectionRange(0, 0);
    } else {
      const id = nextId();
      const next = [...blocks]; next.splice(index + 1, 0, { id, type: "text", text: "" });
      pendingFocus.current = { id, offset: 0 }; update(next);
    }
  }
  return <div ref={root} className="xf-block-editor" role="group" aria-label={ooc ? "皮下商量" : "戏文编辑区"}>
    {blocks.map((block, index) => <div key={block.id} data-block-id={block.id}
      className={block.type === "sms" ? "xf-draft-sms" : "xf-draft-text"}>
      {block.type === "sms" ? <div className="xf-draft-sms-head">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20 11a8 8 0 0 1-8 8H8l-5 3 1.5-5A8 8 0 1 1 20 11Z" /></svg>
        <span>短信 · {mine} 发给 {other}</span>
        <button type="button" onClick={() => remove(block.id)} aria-label="移除短信">移除</button>
      </div> : null}
      <Field block={block} label={block.type === "sms" ? "短信内容" : ooc ? "皮下商量" : "戏文"}
        placeholder={block.type === "sms" ? "输入短信内容" : ooc ? "写给对方写作者，不进戏" : "以" + mine + "说话"}
        onFocus={field => { focused.current = { id: block.id, field }; }}
        onChange={text => update(blocks.map(b => b.id === block.id ? { ...b, text } : b))} />
      {block.type === "sms" ? <button type="button" className="xf-draft-continue" onClick={() => continueAfter(index)}>继续写戏文</button> : null}
    </div>)}
  </div>;
}
