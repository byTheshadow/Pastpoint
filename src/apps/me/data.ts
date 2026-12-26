import { db } from "@kernel/storage";
import { resolveBuiltinAvatar } from "../../ui/builtinAvatars";
import type { MeProfile } from "@kernel/models";

export { photoToDataUrl } from "@kernel/image";

export const PROFILE_ID = "self" as const;

export const emptyPhotos = (): MeProfile["photos"] => [null, null, null];

/** 扩列本人头像：plazaAvatar，否则 photos 里第一张非空。 */
export function plazaAvatarOf(profile?: MeProfile | null): string | undefined {
  const plaza = profile?.plazaAvatar?.trim();
  if (plaza) return resolveBuiltinAvatar(plaza) ?? undefined;
  const photo = profile?.photos?.find((item) => Boolean(item?.trim()));
  return photo?.trim() || undefined;
}

export const meData = {
  get: () => db.get<MeProfile>("me_profile", PROFILE_ID),
  put: (profile: MeProfile) => db.put("me", "me_profile", profile),
};
