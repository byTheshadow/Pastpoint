import type { ReactNode } from "react";
import { Berry } from "./Berry";

export function PaperHeader({
  title,
  lede,
  rotate = -8,
  tool,
}: {
  title: string;
  lede: ReactNode;
  rotate?: number;
  tool?: ReactNode;
}) {
  return (
    <header className="paper-head">
      <h1>{title}</h1>
      <div className="paper-lede-row">
        <p>{lede}</p>
        {tool}
      </div>
      <div className="paper-float">
        <Berry size={300} rotate={rotate} />
      </div>
    </header>
  );
}
