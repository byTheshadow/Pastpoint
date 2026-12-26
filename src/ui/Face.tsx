import { SEED_IDS } from "@kernel/seed";
import { builtinAvatarFor, resolveBuiltinAvatar } from "./builtinAvatars";

/** 扩列本人头像：有 plaza 图就用图；本人无图用网名首字；NPC 仍走 WriterMark。 */
export function Face({
  writerId,
  src,
  name,
  size,
  delay = 0,
  className,
}: {
  writerId: string;
  src?: string | null;
  name?: string;
  size: number;
  delay?: number;
  className?: string;
}) {
  if (src) {
    return (
      <img
        className={className ?? "face-photo"}
        src={resolveBuiltinAvatar(src) ?? src}
        alt=""
        width={size}
        height={size}
      />
    );
  }
  if (writerId === SEED_IDS.humanWriter) {
    const glyph = (name?.trim() || "我").slice(0, 1);
    return (
      <span className={className ?? "face-photo"} aria-hidden="true">
        {glyph}
      </span>
    );
  }
  return <img className={className ?? "face-photo"} src={builtinAvatarFor(writerId)} alt="" width={size} height={size} style={{ animationDelay: `${delay}ms` }} />;
}
