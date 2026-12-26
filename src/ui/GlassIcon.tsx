import type { PointerEvent, ReactNode } from "react";

export type GlassIconName =
  | "mail"
  | "play"
  | "chat"
  | "heart"
  | "user"
  | "lock"
  | "bell"
  | "half"
  | "file";

const GLOW: Record<GlassIconName, [number, number]> = {
  mail: [34, 104],
  play: [34, 104],
  chat: [34, 104],
  heart: [34, 104],
  user: [48, 38],
  lock: [36, 100],
  bell: [44, 74],
  half: [36, 88],
  file: [36, 96],
};

function backboard(name: GlassIconName): ReactNode {
  if (name === "mail") {
    return (
      <rect x="32" y="14" width="56" height="64" rx="10" fill="var(--blue)" transform="rotate(-6 60 46)" />
    );
  }
  if (name === "play") {
    return (
      <rect x="26" y="14" width="68" height="48" rx="12" fill="var(--blue)" transform="rotate(7 60 38)" />
    );
  }
  if (name === "chat") {
    return (
      <rect x="44" y="14" width="62" height="46" rx="16" fill="var(--blue)" transform="rotate(8 75 37)" />
    );
  }
  if (name === "heart") {
    return (
      <path
        d="M60 106C18 78 12 52 27 38C40 26 56 32 60 44C64 32 80 26 93 38C108 52 102 78 60 106Z"
        fill="var(--gl2)"
        transform="translate(16 -8) rotate(12 60 60) translate(60 60) scale(.78) translate(-60 -60)"
      />
    );
  }
  if (name === "user") {
    return <path d="M16 114C16 86 36 76 60 76C84 76 104 86 104 114Z" fill="var(--blue)" />;
  }
  if (name === "lock") {
    return (
      <path
        d="M38 56V44A22 22 0 0 1 82 44V56"
        fill="none"
        stroke="var(--blue)"
        strokeWidth="12"
        strokeLinecap="round"
      />
    );
  }
  if (name === "bell") {
    return (
      <>
        <circle cx="60" cy="98" r="11" fill="var(--blue)" />
        <circle cx="88" cy="30" r="16" fill="var(--blue)" />
      </>
    );
  }
  if (name === "half") {
    return <circle cx="86" cy="36" r="26" fill="var(--blue)" />;
  }
  return (
    <rect x="30" y="16" width="52" height="68" rx="10" fill="var(--blue)" transform="rotate(-8 56 50)" />
  );
}

export function GlassIcon({
  name,
  size = 56,
}: {
  name: GlassIconName;
  size?: number;
}) {
  const [cx, cy] = GLOW[name];
  const glow = size > 24;
  return (
    <svg className="ic" viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      {backboard(name)}
      <g clipPath={`url(#pp-c-${name})`}>
        <rect width="120" height="120" fill="url(#pp-gl)" />
        {glow ? (
          <circle className="gb" cx={cx} cy={cy} r="26" fill="var(--blue)" filter="url(#pp-ib)" />
        ) : null}
      </g>
      <use href={`#pp-s-${name}`} fill="none" stroke="#fff" strokeOpacity={0.8} />
      {name === "play" ? <path d="M53 62L74 73L53 84Z" fill="#fff" /> : null}
    </svg>
  );
}

export function trackGlassLight(event: PointerEvent<HTMLElement>) {
  const rect = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty("--mx", `${event.clientX - rect.left}px`);
  event.currentTarget.style.setProperty("--my", `${event.clientY - rect.top}px`);
}
