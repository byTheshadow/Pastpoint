export function PaperDefs() {
  return (
    <svg className="paper-defs" aria-hidden="true">
      <defs>
        <filter id="pp-ib" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="11" />
        </filter>
        <linearGradient id="pp-gl" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--gl1)" />
          <stop offset="1" stopColor="var(--gl2)" />
        </linearGradient>
        <rect id="pp-s-mail" x="14" y="52" width="92" height="56" rx="14" />
        <rect id="pp-s-play" x="14" y="42" width="92" height="60" rx="16" transform="rotate(-5 60 72)" />
        <path
          id="pp-s-chat"
          d="M32 40H72A18 18 0 0 1 90 58V76A18 18 0 0 1 72 94H48L30 108V94H32A18 18 0 0 1 14 76V58A18 18 0 0 1 32 40Z"
        />
        <path
          id="pp-s-heart"
          d="M60 106C18 78 12 52 27 38C40 26 56 32 60 44C64 32 80 26 93 38C108 52 102 78 60 106Z"
        />
        <circle id="pp-s-user" cx="60" cy="46" r="30" />
        <rect id="pp-s-lock" x="20" y="52" width="80" height="54" rx="18" />
        <path id="pp-s-bell" d="M60 22C42 22 34 36 34 52V68L22 84H98L86 68V52C86 36 78 22 60 22Z" />
        <circle id="pp-s-half" cx="54" cy="68" r="38" />
        <path
          id="pp-s-file"
          d="M16 46H48L58 34H104A10 10 0 0 1 114 44V96A10 10 0 0 1 104 106H16A10 10 0 0 1 6 96V56A10 10 0 0 1 16 46Z"
        />
        <clipPath id="pp-c-mail">
          <use href="#pp-s-mail" />
        </clipPath>
        <clipPath id="pp-c-play">
          <use href="#pp-s-play" />
        </clipPath>
        <clipPath id="pp-c-chat">
          <use href="#pp-s-chat" />
        </clipPath>
        <clipPath id="pp-c-heart">
          <use href="#pp-s-heart" />
        </clipPath>
        <clipPath id="pp-c-user">
          <use href="#pp-s-user" />
        </clipPath>
        <clipPath id="pp-c-lock">
          <use href="#pp-s-lock" />
        </clipPath>
        <clipPath id="pp-c-bell">
          <use href="#pp-s-bell" />
        </clipPath>
        <clipPath id="pp-c-half">
          <use href="#pp-s-half" />
        </clipPath>
        <clipPath id="pp-c-file">
          <use href="#pp-s-file" />
        </clipPath>
        <filter id="pp-fb06">
          <feGaussianBlur stdDeviation=".7" />
        </filter>
        <filter id="pp-fb2" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2" />
        </filter>
        <filter id="pp-fb4" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
        <filter id="pp-fb8" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="8" />
        </filter>
        <filter id="pp-fb14" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
        <filter id="pp-nz" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="4" />
          <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .9 -.25" />
        </filter>
        <filter id="pp-vein" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".085" numOctaves="3" seed="7" result="n" />
          <feColorMatrix
            in="n"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0"
            result="c"
          />
          <feComponentTransfer in="c" result="r">
            <feFuncA type="table" tableValues="0 0 0 0 .7 1 .7 0 0 0 0" />
          </feComponentTransfer>
          <feFlood floodColor="var(--blue)" result="tint" />
          <feComposite in="tint" in2="r" operator="in" result="colored" />
          <feComposite in="colored" in2="SourceAlpha" operator="in" />
        </filter>
        <filter id="pp-vein2" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".2" numOctaves="2" seed="21" result="n" />
          <feColorMatrix
            in="n"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0"
            result="c"
          />
          <feComponentTransfer in="c" result="r">
            <feFuncA type="table" tableValues="0 0 0 0 0 .9 0 0 0 0 0" />
          </feComponentTransfer>
          <feFlood floodColor="var(--blue)" result="tint" />
          <feComposite in="tint" in2="r" operator="in" result="colored" />
          <feComposite in="colored" in2="SourceAlpha" operator="in" />
        </filter>
        <radialGradient id="pp-xBody" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#fff" />
          <stop offset=".3" stopColor="var(--gl1)" />
          <stop offset=".7" stopColor="var(--gl2)" />
          <stop offset="1" stopColor="var(--blue-sky)" />
        </radialGradient>
        <radialGradient id="pp-xVeil" cx=".3" cy=".22" r=".8">
          <stop offset="0" stopColor="#fff" stopOpacity=".6" />
          <stop offset=".5" stopColor="#fff" stopOpacity=".12" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="pp-xCav" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#fff" />
          <stop offset=".6" stopColor="var(--gl1)" />
          <stop offset="1" stopColor="var(--gl2)" />
        </radialGradient>
        <path
          id="pp-star5"
          d="M0,-13 L3.8,-5.3 L12.4,-4 L6.2,2 L7.6,10.5 L0,6.5 L-7.6,10.5 L-6.2,2 L-12.4,-4 L-3.8,-5.3 Z"
        />
        <g id="pp-xberry">
          <circle r="60" fill="var(--blue)" opacity=".38" filter="url(#pp-fb14)" />
          <circle r="50" fill="url(#pp-xBody)" />
          <use href="#pp-star5" transform="rotate(14) scale(2.35)" fill="var(--deep)" opacity=".9" filter="url(#pp-fb8)" />
          <use href="#pp-star5" transform="rotate(14) scale(1.7)" fill="var(--blue)" opacity=".85" filter="url(#pp-fb4)" />
          <circle r="50" fill="var(--blue)" filter="url(#pp-vein)" opacity=".8" />
          <circle r="50" fill="var(--blue)" filter="url(#pp-vein2)" opacity=".45" />
          <circle r="30" fill="none" stroke="var(--blue-sky)" strokeWidth="40" strokeDasharray=".7 2.7" opacity=".38" />
          <use href="#pp-star5" transform="rotate(14) scale(1.05)" fill="url(#pp-xCav)" />
          <use
            href="#pp-star5"
            transform="rotate(14) scale(1.05)"
            fill="none"
            stroke="var(--deep)"
            strokeWidth=".9"
            opacity=".7"
          />
          <circle r="5.5" fill="#fff" filter="url(#pp-fb2)" />
          <circle r="3.2" fill="#fff" />
          <circle r="49.2" fill="none" stroke="var(--deep)" strokeWidth="2.4" filter="url(#pp-fb06)" />
          <circle r="45.5" fill="none" stroke="var(--blue)" strokeWidth="1" opacity=".55" filter="url(#pp-fb06)" />
          <circle r="50" fill="url(#pp-xVeil)" />
          <ellipse
            cx="-21"
            cy="-24"
            rx="14"
            ry="6"
            transform="rotate(-40 -21 -24)"
            fill="#fff"
            opacity=".65"
            filter="url(#pp-fb4)"
          />
          <circle r="50" filter="url(#pp-nz)" opacity=".16" style={{ mixBlendMode: "screen" }} />
        </g>
      </defs>
    </svg>
  );
}
