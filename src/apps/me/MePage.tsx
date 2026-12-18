import { AppPane } from "@apps/_shared/AppPane";
import { useStoreList } from "@apps/_shared/useStore";
import type { Skin, Writer } from "@kernel/models";
import { PaperHeader } from "../../ui/PaperHeader";

export function MePage() {
  const writers = useStoreList<Writer>("kernel_writers");
  const skins = useStoreList<Skin>("kernel_skins");
  const me = writers.rows.find((w) => w.kind === "human");
  const mySkins = skins.rows.filter((s) => s.writerId === me?.id);

  return (
    <AppPane appId="me">
      <PaperHeader title="我的" rotate={12} lede="写作者主页读 kernel 身份仓（只读）。装饰数据以后单独开仓。" />
      {me ? (
        <>
          <h2>{me.cn}</h2>
          <p>{me.bio}</p>
          <h3>皮</h3>
          <ul>
            {mySkins.map((skin) => (
              <li key={skin.id}>
                {skin.name} — {skin.summary}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="muted">身份尚未写入。</p>
      )}
    </AppPane>
  );
}

export default MePage;
