import { Children, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type SelectHTMLAttributes } from "react";
import { FramePortal } from "./FramePortal";
import "./form-controls.css";

type OptionProps = { value?: string | number; disabled?: boolean; children?: ReactNode; label?: string };
type Choice = { value: string; label: string; disabled: boolean };

function choicesFrom(children: ReactNode): Choice[] {
  return Children.toArray(children).flatMap(child => {
    if (!isValidElement<OptionProps>(child) || child.type !== "option") return [];
    const { value, children: label, disabled, label: explicit } = child.props;
    const text = explicit ?? (Array.isArray(label) ? label.join("") : String(label ?? ""));
    return [{ value: String(value ?? text), label: text, disabled: Boolean(disabled) }];
  });
}

/** A themed single-choice select. The hidden native element preserves form values
 * and React's select change event for existing callers. */
export function SelectControl(props: SelectHTMLAttributes<HTMLSelectElement>) {
  const { children, value, disabled, onChange, "aria-label": ariaLabel, ...rest } = props;
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const native = useRef<HTMLSelectElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [label, setLabel] = useState(ariaLabel ?? "");
  const [position, setPosition] = useState<{ left: number; top: number; width: number; maxHeight: number }>({ left: 0, top: 0, width: 0, maxHeight: 240 });
  const choices = choicesFrom(children);
  const selected = choices.findIndex(item => item.value === String(value ?? ""));

  useLayoutEffect(() => {
    if (ariaLabel) { setLabel(ariaLabel); return; }
    const wrapper = trigger.current?.parentElement;
    const parent = wrapper?.closest("label");
    if (!parent) return;
    const text = Array.from(parent.childNodes).filter(node => node !== wrapper).map(node => node.textContent ?? "").join("").trim();
    setLabel(text);
  }, [ariaLabel]);

  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect) return;
      const margin = 8;
      const below = window.innerHeight - rect.bottom - margin;
      const above = rect.top - margin;
      const useAbove = below < Math.min(220, choices.length * 40 + 12) && above > below;
      const maxHeight = Math.max(48, Math.min(280, useAbove ? above : below));
      const height = Math.min(maxHeight, choices.length * 40 + 12);
      setPosition({ left: Math.max(margin, Math.min(rect.left, window.innerWidth - rect.width - margin)), top: useAbove ? rect.top - height : rect.bottom, width: rect.width, maxHeight });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [open, choices.length]);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      const node = event.target as Node;
      if (!trigger.current?.contains(node) && !menu.current?.contains(node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);

  useEffect(() => {
    if (!open || active < 0 || !menu.current) return;
    const item = menu.current.children[active] as HTMLElement | undefined;
    if (!item) return;
    if (item.offsetTop < menu.current.scrollTop) menu.current.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > menu.current.scrollTop + menu.current.clientHeight) {
      menu.current.scrollTop = item.offsetTop + item.offsetHeight - menu.current.clientHeight;
    }
  }, [open, active]);

  function show() {
    if (disabled || !choices.length) return;
    setActive(selected >= 0 && !choices[selected].disabled ? selected : choices.findIndex(item => !item.disabled));
    setOpen(true);
  }

  function choose(index: number) {
    const choice = choices[index];
    if (!choice || choice.disabled || !native.current) return;
    if (choice.value !== String(value ?? "")) {
      native.current.value = choice.value;
      native.current.dispatchEvent(new Event("change", { bubbles: true }));
    }
    setOpen(false);
    trigger.current?.focus();
  }

  function move(direction: number) {
    const start = active < 0 ? (direction > 0 ? -1 : choices.length) : active;
    for (let step = 1; step <= choices.length; step++) {
      const index = (start + direction * step + choices.length * 2) % choices.length;
      if (!choices[index].disabled) { setActive(index); return; }
    }
  }

  function onKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape") { if (open) { event.preventDefault(); event.stopPropagation(); setOpen(false); } return; }
    if (event.key === "Tab") { setOpen(false); return; }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) show(); else move(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      if (!open) show();
      const index = event.key === "Home" ? choices.findIndex(item => !item.disabled) : choices.reduce((last, item, index) => item.disabled ? last : index, -1);
      setActive(index);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open) choose(active); else show();
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const index = choices.findIndex(item => !item.disabled && item.label.toLocaleLowerCase().startsWith(event.key.toLocaleLowerCase()));
      if (index >= 0) { event.preventDefault(); if (!open) setOpen(true); setActive(index); }
    }
  }

  return <span className="select-control">
    <select {...rest} ref={native} value={value} disabled={disabled} onChange={onChange} hidden tabIndex={-1} aria-hidden="true">{children}</select>
    <button ref={trigger} type="button" className="select-control-trigger" role="combobox"
      aria-label={label || "选择"} aria-expanded={open} aria-controls={open ? id : undefined}
      aria-activedescendant={open && active >= 0 ? id + "-" + active : undefined}
      aria-haspopup="listbox" disabled={disabled} onKeyDown={onKey}
      onClick={() => open ? setOpen(false) : show()}>
      <span>{choices[selected]?.label || "请选择"}</span><i aria-hidden="true" />
    </button>
    {open && <FramePortal><div ref={menu} id={id} role="listbox" aria-label={label || "选项"}
      className="select-control-menu" style={{ position: "fixed", left: position.left, top: position.top, width: position.width, maxHeight: position.maxHeight }}
      onPointerDown={event => event.preventDefault()}>
      {choices.map((choice, index) => <div key={choice.value + "-" + index} id={id + "-" + index} role="option"
        aria-selected={index === selected} aria-disabled={choice.disabled || undefined}
        className={"select-control-option" + (index === active ? " is-active" : "") + (index === selected ? " is-selected" : "")}
        onMouseMove={() => { if (!choice.disabled) setActive(index); }} onClick={() => choose(index)}>
        <span>{choice.label}</span>{index === selected && <b aria-hidden="true">✓</b>}
      </div>)}
    </div></FramePortal>}
  </span>;
}
