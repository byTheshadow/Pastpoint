/** Portable SVG portraits. Stored as data URLs when selected for the plaza. */
const portraits = [
  { name: "晨雾", colors: ["#f4d9c9", "#b77d83", "#805d78"], shape: '<circle cx="57" cy="56" r="27" fill="url(#orb)"/><path d="M20 91 Q58 67 107 86" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="3"/>' },
  { name: "月湾", colors: ["#dce0f7", "#8588bd", "#52557f"], shape: '<path d="M72 27a34 34 0 1 0 20 58A31 31 0 0 1 72 27Z" fill="url(#orb)"/><circle cx="88" cy="40" r="4" fill="#fff" opacity=".9"/>' },
  { name: "苔光", colors: ["#e1efd5", "#8eae83", "#496d59"], shape: '<path d="M34 89Q26 40 91 28Q99 80 34 89Z" fill="url(#orb)"/><path d="M33 93Q59 64 83 39" fill="none" stroke="#fff" stroke-opacity=".65" stroke-width="2"/>' },
  { name: "海盐", colors: ["#d9f0ef", "#7aafb7", "#476e8d"], shape: '<circle cx="60" cy="60" r="32" fill="url(#orb)"/><ellipse cx="60" cy="63" rx="47" ry="12" transform="rotate(-22 60 63)" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="3"/>' },
  { name: "桃汽", colors: ["#ffe0e4", "#d88da7", "#a65a85"], shape: '<path d="M60 94C49 82 26 65 30 46Q36 24 60 39Q83 22 91 45C98 63 73 82 60 94Z" fill="url(#orb)"/><ellipse cx="45" cy="45" rx="9" ry="5" fill="#fff" opacity=".55" transform="rotate(-25 45 45)"/>' },
  { name: "琥珀", colors: ["#fae8c9", "#d6a36d", "#966544"], shape: '<path d="M60 25 91 48 80 88 40 88 29 48Z" fill="url(#orb)"/><path d="M29 48h62M40 88 49 48 60 25 72 48 80 88" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>' },
  { name: "雪铃", colors: ["#e5e7f3", "#a5aec8", "#6d799a"], shape: '<path d="M60 25Q81 26 83 49L91 75Q60 87 29 75L37 49Q39 26 60 25Z" fill="url(#orb)"/><circle cx="60" cy="87" r="7" fill="url(#orb)"/>' },
  { name: "紫藤", colors: ["#f0ddf5", "#b18ec4", "#775b99"], shape: '<circle cx="49" cy="49" r="20" fill="url(#orb)"/><circle cx="76" cy="54" r="17" fill="url(#orb)"/><circle cx="59" cy="73" r="21" fill="url(#orb)"/><circle cx="60" cy="90" r="10" fill="url(#orb)"/>' },
] as const;

export const BUILTIN_AVATARS = portraits.map((portrait, index) => {
  const [light, mid, dark] = portrait.colors;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs>
    <radialGradient id="bg" cx="28%" cy="22%" r="90%"><stop stop-color="#fff"/><stop offset=".55" stop-color="${light}"/><stop offset="1" stop-color="${mid}"/></radialGradient>
    <radialGradient id="orb" cx="30%" cy="24%" r="78%"><stop stop-color="#fff"/><stop offset=".28" stop-color="${light}"/><stop offset=".65" stop-color="${mid}"/><stop offset="1" stop-color="${dark}"/></radialGradient>
  </defs><rect width="120" height="120" rx="28" fill="url(#bg)"/><circle cx="98" cy="24" r="18" fill="${light}" opacity=".5"/>${portrait.shape}</svg>`;
  return { id: index, name: portrait.name, src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg) };
});

export function builtinAvatarFor(id: string) {
  let hash = 2166136261;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return BUILTIN_AVATARS[(hash >>> 0) % BUILTIN_AVATARS.length].src;
}