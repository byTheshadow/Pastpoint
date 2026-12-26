import { BUILTIN_AVATARS as legacy } from "./legacyBuiltinAvatars";

const names = ["玫瑰雾", "浅岚", "青苔", "紫霭", "杏光", "海潮", "暮绯", "银蓝"] as const;

/** Full-bleed diffuse artwork. Stable public paths also survive app updates. */
export const BUILTIN_AVATARS = names.map((name, id) => ({
  id,
  name,
  src: import.meta.env.BASE_URL + "avatars/diffuse-" + id + ".jpg",
}));

export function builtinAvatarFor(id: string) {
  let hash = 2166136261;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return BUILTIN_AVATARS[(hash >>> 0) % BUILTIN_AVATARS.length].src;
}

/** Upgrade only exact bundled SVGs. User-uploaded images are left untouched. */
export function resolveBuiltinAvatar(src: string | null | undefined) {
  if (!src) return src;
  const index = legacy.findIndex(avatar => avatar.src === src);
  return index < 0 ? src : BUILTIN_AVATARS[index]?.src ?? src;
}
