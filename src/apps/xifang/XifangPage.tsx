import { AppPane } from "@apps/_shared/AppPane";
import { useStoreList } from "@apps/_shared/useStore";
import type { PlayRoom } from "@kernel/models";

export function XifangPage() {
  const rooms = useStoreList<PlayRoom>("xifang_rooms");

  return (
    <AppPane appId="xifang">
      <p className="lede">
        每一场都是两张皮的独立空间。先试戏，再转正式场。同一对皮可以同时有两场：一场初见，一场旧友，互不串。
      </p>
      {rooms.rows.length === 0 ? (
        <p className="muted">还没有开场。约戏同意后会先进入试戏。</p>
      ) : (
        <ul>
          {rooms.rows.map((room) => (
            <li key={room.id}>
              {room.relation} · {room.stage === "try" ? "试戏" : "正式"} · {room.status}
            </li>
          ))}
        </ul>
      )}
    </AppPane>
  );
}

export default XifangPage;
