import type { LauncherIcon } from "@kernel/apps";

export function Glyph({ icon }: { icon: LauncherIcon; label?: string }) {
  return <img className="disc-art" src={icon.src} alt="" width={72} height={72} />;
}
