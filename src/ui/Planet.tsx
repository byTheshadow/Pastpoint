import { useId, type CSSProperties } from "react";

const PLANET = {
  card: 72,
};

export function Planet({
  size = PLANET.card,
  delay = 0,
}: {
  size?: number;
  delay?: number;
}) {
  const uid = useId().replace(/:/g, "");
  const core = `pp-planet-core-${uid}`;
  const glow = `pp-planet-glow-${uid}`;
  return (
    <svg
      className="planet"
      viewBox="0 0 120 120"
      width={size}
      height={size}
      aria-hidden="true"
      style={{ "--planet-delay": `${delay}ms` } as CSSProperties}
    >
      <defs>
        <radialGradient id={core} cx="38%" cy="34%" r="62%">
          <stop offset="0%" stopColor="#dce7ff" />
          <stop offset="42%" stopColor="#7ea0ff" />
          <stop offset="100%" stopColor="#2f6bff" />
        </radialGradient>
        <radialGradient id={glow} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(47, 107, 255, 0.35)" />
          <stop offset="100%" stopColor="rgba(47, 107, 255, 0)" />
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
        stroke="rgba(0, 102, 255, 0.35)"
        strokeWidth="1.5"
      />
      <circle className="planet-core" cx="60" cy="58" r="20" fill={`url(#${core})`} />
      <ellipse cx="52" cy="50" rx="8" ry="4" fill="rgba(255, 255, 255, 0.55)" transform="rotate(-28 52 50)" />
      <circle className="planet-moon" cx="92" cy="42" r="3.5" fill="#b7c9ff" />
    </svg>
  );
}
