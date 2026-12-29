import type { Skin } from "@kernel/models";
import { Face } from "../../ui/Face";
import { SEED_IDS } from "@kernel/seed";
import "./room-profile.css";

export function RoomProfileCard({ skin, side, avatar, onClick, compact = false }: {
  skin?: Skin; side: "user" | "char"; avatar?: string; onClick?: () => void; compact?: boolean;
}) {
  const content = <>
    <span className="xf-profile-portrait">
      <Face writerId={skin?.writerId ?? SEED_IDS.humanWriter} src={avatar} name={skin?.name} size={compact ? 34 : 52} />
    </span>
    <span className="xf-profile-card-copy"><small>{side === "user" ? "我的角色" : "对方角色"}</small>
      <strong>{skin?.name ?? "未命名角色"}</strong>
      <span className="xf-profile-preview">{skin?.background || skin?.summary || "尚未填写背景"}</span>
    </span>
    {onClick ? <span className="xf-profile-arrow" aria-hidden="true">↗</span> : null}
  </>;
  return onClick
    ? <button type="button" className={"xf-profile-card is-" + side} onClick={onClick}>{content}</button>
    : <div className={"xf-profile-card is-" + side}>{content}</div>;
}
