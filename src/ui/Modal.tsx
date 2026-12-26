import { useEffect, useRef, useState } from "react";
import { FramePortal } from "./FramePortal";
import { GlassIcon, type GlassIconName } from "./GlassIcon";

export type ModalSpec = {
  icon: GlassIconName;
  title: string;
  summary: string;
  placeholder?: string;
  confirmLabel: string;
  cancelLabel?: string | null;
  onConfirm: (value: string) => void | Promise<void>;
  onCancel?: () => void | Promise<void>;
};

export function Modal({
  spec,
  busy = false,
  onClose,
}: {
  spec: ModalSpec;
  busy?: boolean;
  onClose: () => void;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const pending = busy || submitting;
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setValue("");
    setError(null);
    const node = areaRef.current ?? okRef.current;
    const id = window.setTimeout(() => node?.focus(), 40);
    return () => window.clearTimeout(id);
  }, [spec]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy && !submittingRef.current) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  async function confirm() {
    if (busy || submittingRef.current) return;
    if (spec.placeholder && !value.trim()) {
      areaRef.current?.focus();
      return;
    }
    setError(null);
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await spec.onConfirm(value.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const cancel = spec.cancelLabel === null ? null : (spec.cancelLabel ?? "取消");

  return (
    <FramePortal>
    <div
      className="scrim"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy && !submittingRef.current) onClose();
      }}
    >
      <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="paper-dlg-title">
        <div className="dlg-body">
          <span className="icw">
            <GlassIcon name={spec.icon} size={56} />
          </span>
          <h3 id="paper-dlg-title">{spec.title}</h3>
          <p>{spec.summary}</p>
          {spec.placeholder ? (
            <textarea
              ref={areaRef}
              placeholder={spec.placeholder}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              aria-label={spec.placeholder}
            />
          ) : null}
          {error ? <p className="dlg-error">{error}</p> : null}
        </div>
        <div className="r">
          {cancel ? (
            <button
              type="button"
              className="pill"
              disabled={pending}
              onClick={() => {
                if (busy || submittingRef.current) return;
                submittingRef.current = true;
                setSubmitting(true);
                void (async () => {
                  try { await spec.onCancel?.(); onClose(); }
                  catch (err) { setError(err instanceof Error ? err.message : String(err)); }
                  finally { submittingRef.current = false; setSubmitting(false); }
                })();
              }}
            >
              {cancel}
            </button>
          ) : null}
          <button
            ref={okRef}
            type="button"
            className="pill pri"
            disabled={pending || (Boolean(spec.placeholder) && !value.trim())}
            onClick={() => void confirm()}
          >
            {pending ? "请稍等…" : spec.confirmLabel}
          </button>
        </div>
      </div>
    </div>
    </FramePortal>
  );
}

export function PaperToast({ text }: { text: string | null }) {
  return (
    <div className={text ? "paper-toast on" : "paper-toast"} role="status">
      {text ?? ""}
    </div>
  );
}
