import { AppPane } from "@apps/_shared/AppPane";
import { useStoreList } from "@apps/_shared/useStore";
import type { PlayRecord } from "@kernel/models";

export function XiluPage() {
  const records = useStoreList<PlayRecord>("xilu_records");

  return (
    <AppPane appId="xilu">
      <p className="lede">戏录默认私密。公开是明确的晒戏动作，不会从戏房自动发出。</p>
      {records.rows.length === 0 ? (
        <p className="muted">还没有戏录草稿。</p>
      ) : (
        <ul>
          {records.rows.map((record) => (
            <li key={record.id}>
              {record.title}
              {record.published ? " · 已晒戏" : " · 私密"}
            </li>
          ))}
        </ul>
      )}
    </AppPane>
  );
}

export default XiluPage;
