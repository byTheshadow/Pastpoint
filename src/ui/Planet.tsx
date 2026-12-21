import { WriterMark } from "./WriterMark";

const PLANET = {
  card: 72,
};

/** 默认行星剪影。写作者头像请用 WriterMark，按 writerId 稳定选形。 */
export function Planet({
  size = PLANET.card,
  delay = 0,
  writerId = "planet",
}: {
  size?: number;
  delay?: number;
  writerId?: string;
}) {
  return <WriterMark writerId={writerId} size={size} delay={delay} kind="planet" />;
}
