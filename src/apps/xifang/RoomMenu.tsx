import { useEffect, useRef, useState } from "react";
import { Plus, Settings } from "../../ui/icons";
import "./room-menu.css";

function Archive({ size }: { size: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="5" rx="1.5" /><path d="M5 9v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M9 13h6" /></svg>;
}
function Flag({ size }: { size: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 21V4m0 1c5-4 9 4 15 0v11c-6 4-10-4-15 0" /></svg>;
}
type Props = {
  open: boolean;
  busy: boolean;
  canPromote: boolean;
  promoting: boolean;
  onSave: (close: boolean) => void;
  onSettings: () => void;
  onPhone: () => void;
  onScene: () => void;
  onPromote: () => void;
};

export function RoomMenu({ open, busy, canPromote, promoting, onSave, onSettings, onPhone, onScene, onPromote }: Props) {
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!expanded) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setExpanded(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") { setExpanded(false); trigger.current?.focus(); }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [expanded]);
  const run = (action: () => void) => () => { setExpanded(false); action(); };
  return <div className={"xf-room-menu" + (expanded ? " is-expanded" : "")} ref={root}>
    <button ref={trigger} type="button" className="xf-menu-trigger" aria-label="场次操作"
      aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>
      <span className="xf-menu-lines" aria-hidden="true"><i /><i /><i /></span>
    </button>
    <div className="xf-menu-reveal" aria-hidden={!expanded}>
      <div className="xf-menu-clip"><div className="xf-menu-panel">
        <button type="button" tabIndex={expanded ? 0 : -1} onClick={run(onSettings)}><Settings size={17} />聊天设置</button>
        <button type="button" tabIndex={expanded ? 0 : -1} onClick={run(onPhone)}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="3" /><path d="M10 5h4m-3 14h2" /></svg>虚拟手机</button>
        {open ? <button type="button" tabIndex={expanded ? 0 : -1} disabled={busy} onClick={run(onScene)}><Plus size={17} />开启新的一幕</button> : null}
        {canPromote ? <button type="button" tabIndex={expanded ? 0 : -1} disabled={busy || promoting} onClick={run(onPromote)}><Flag size={17} />{promoting ? "正在开场…" : "开正式场"}</button> : null}
        <button type="button" tabIndex={expanded ? 0 : -1} disabled={busy} onClick={run(() => onSave(false))}><Archive size={17} />{open ? "存档" : "整理存档"}</button>
        {open ? <button type="button" tabIndex={expanded ? 0 : -1} disabled={busy} onClick={run(() => onSave(true))}><Flag size={17} />结戏</button> : null}
      </div></div>
    </div>
  </div>;
}
