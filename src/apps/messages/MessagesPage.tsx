import { AppPane } from "@apps/_shared/AppPane";
import { useStoreList } from "@apps/_shared/useStore";
import type { InboxItem } from "@kernel/models";
import { PaperHeader } from "../../ui/PaperHeader";

export function MessagesPage() {
  const inbox = useStoreList<InboxItem>("messages_inbox");

  return (
    <AppPane appId="messages">
      <PaperHeader
        title="来信"
        rotate={18}
        lede="收扩列申请、约戏邀请和皮下名片。这里只存投递，不存戏文。"
      />
      {inbox.rows.length === 0 ? (
        <p className="muted">信箱空着。圈子推进时偶尔会有缘由地来一封。</p>
      ) : (
        <ul>
          {inbox.rows.map((item) => (
            <li key={item.id}>
              {item.title} — {item.body}
            </li>
          ))}
        </ul>
      )}
    </AppPane>
  );
}

export default MessagesPage;
