import { useId, type CSSProperties } from "react";

const MARKS = ["planet", "moon", "lamp", "ticket", "ripple", "snow"] as const;
export type WriterMarkKind = (typeof MARKS)[number];

const SIZE = { card: 72 };

function hashKind(writerId: string): WriterMarkKind {
  let h = 2166136261;
  for (let i = 0; i < writerId.length; i++) {
    h ^= writerId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return MARKS[Math.abs(h) % MARKS.length];
}

export function WriterMark({
  writerId,
  size = SIZE.card,
  delay = 0,
  kind: kindProp,
}: {
  writerId: string;
  size?: number;
  delay?: number;
  kind?: WriterMarkKind;
}) {
  const uid = useId().replace(/:/g, "");
  const kind = kindProp ?? hashKind(writerId || "writer");
  const style = { "--planet-delay": `${delay}ms` } as CSSProperties;
  return (
    <svg
      className={`planet writer-mark writer-mark-${kind}`}
      viewBox="0 0 120 120"
      width={size}
      height={size}
      aria-hidden="true"
      style={style}
    >
      <Glyph kind={kind} uid={uid} />
    </svg>
  );
}

function Glyph({ kind, uid }: { kind: WriterMarkKind; uid: string }) {
  if (kind === "moon") {
    return (
      <>
        <circle className="planet-glow" cx="60" cy="60" r="46" fill="var(--gl1)" opacity="0.45" />
        <path
          fill="currentColor"
          d="M70 22c-20 4-34 22-34 42s14 38 34 42c-24 2-46-16-46-42S46 20 70 22Z"
        />
        <circle cx="78" cy="36" r="5" fill="var(--gl1)" opacity="0.85" />
      </>
    );
  }
  if (kind === "lamp") {
    return (
      <>
        <circle className="planet-glow" cx="60" cy="52" r="40" fill="var(--gl1)" opacity="0.4" />
        <path
          fill="currentColor"
          d="M44 38c0-10 7-18 16-18s16 8 16 18c8 4 12 12 12 20H32c0-8 4-16 12-20Zm4 42h24v8H48v-8Zm6 12h12v8H54v-8Z"
        />
        <ellipse cx="60" cy="54" rx="10" ry="8" fill="var(--gl1)" />
      </>
    );
  }
  if (kind === "ticket") {
    return (
      <>
        <circle className="planet-glow" cx="60" cy="60" r="44" fill="var(--gl1)" opacity="0.35" />
        <path
          fill="currentColor"
          d="M28 44c0-6 5-10 10-10h44c5 0 10 4 10 10v8c-6 0-10 4-10 8s4 8 10 8v8c0 6-5 10-10 10H38c-5 0-10-4-10-10v-8c6 0 10-4 10-8s-4-8-10-8v-8Z"
        />
        <path
          fill="none"
          stroke="var(--gl1)"
          strokeWidth="3"
          strokeDasharray="4 6"
          d="M50 40v40"
        />
      </>
    );
  }
  if (kind === "ripple") {
    return (
      <>
        <circle className="planet-glow" cx="60" cy="60" r="46" fill="var(--gl1)" opacity="0.35" />
        <circle cx="60" cy="60" r="28" fill="none" stroke="currentColor" strokeWidth="5" />
        <circle cx="60" cy="60" r="18" fill="none" stroke="currentColor" strokeWidth="4" opacity="0.7" />
        <circle cx="60" cy="60" r="8" fill="currentColor" />
      </>
    );
  }
  if (kind === "snow") {
    return (
      <>
        <circle className="planet-glow" cx="60" cy="60" r="44" fill="var(--gl1)" opacity="0.4" />
        <g fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round">
          <path d="M60 28v64M32 44l56 32M32 76l56-32" />
          <path d="M48 34l12-6 12 6M48 86l12 6 12-6M28 52l4-12 12-2M88 52l-4-12-12-2M28 68l4 12 12 2M88 68l-4 12-12 2" />
        </g>
      </>
    );
  }
  const core = `pp-wm-core-${uid}`;
  const glow = `pp-wm-glow-${uid}`;
  return (
    <>
      <defs>
        <radialGradient id={core} cx="38%" cy="34%" r="62%">
          <stop offset="0%" stopColor="var(--gl1)" />
          <stop offset="42%" stopColor="var(--gl2)" />
          <stop offset="100%" stopColor="var(--blue)" />
        </radialGradient>
        <radialGradient id={glow} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--blue)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--blue)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle className="planet-glow" cx="60" cy="60" r="48" fill={`url(#${glow})`} />
      <ellipse
        className="planet-ring"
        cx="60"
        cy="62"
        rx="40"
        ry="13"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />
      <circle className="planet-core" cx="60" cy="58" r="20" fill={`url(#${core})`} />
      <ellipse cx="52" cy="50" rx="8" ry="4" fill="var(--gl1)" opacity="0.7" transform="rotate(-28 52 50)" />
      <circle className="planet-moon" cx="92" cy="42" r="3.5" fill="var(--gl2)" />
    </>
  );
}
