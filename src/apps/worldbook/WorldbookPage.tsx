import { AppPane } from "@apps/_shared/AppPane";
import { useStoreList } from "@apps/_shared/useStore";
import type { WorldbookEntry } from "@kernel/models";
import { PaperHeader } from "../../ui/PaperHeader";

export function WorldbookPage() {
  const entries = useStoreList<WorldbookEntry>("worldbook_entries");

  return (
    <AppPane appId="worldbook">
      <PaperHeader
        title="设定集"
        rotate={8}
        lede="设定集按范围绑定。全局规则不能被单场悄悄关掉。技术文档里仍叫世界书。"
      />
      {entries.rows.map((entry) => (
        <article key={entry.id} className="card">
          <h3>{entry.title}</h3>
          <p className="muted">
            {entry.scope.kind} · {entry.trigger} · {entry.enabled ? "开" : "关"}
          </p>
          <p>{entry.content}</p>
        </article>
      ))}
    </AppPane>
  );
}

export default WorldbookPage;
