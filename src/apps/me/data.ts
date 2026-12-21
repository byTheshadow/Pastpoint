import { db } from "@kernel/storage";
import type { MeProfile } from "@kernel/models";

export const PROFILE_ID = "self" as const;

export const emptyPhotos = (): MeProfile["photos"] => [null, null, null];

export const meData = {
  get: () => db.get<MeProfile>("me_profile", PROFILE_ID),
  put: (profile: MeProfile) => db.put("me", "me_profile", profile),
};

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_EDGE = 640;
const JPEG_Q = 0.68;

export async function photoToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("请选择图片文件。");
  if (file.size > MAX_BYTES) throw new Error("照片太大，请换一张更小的。");

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("无法处理这张照片。");
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", JPEG_Q);
}
