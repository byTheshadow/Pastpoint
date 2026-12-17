import { AppPane } from "@apps/_shared/AppPane";
import { useStoreList } from "@apps/_shared/useStore";
import type { Friendship, KuoliePost, KuolieTrial } from "@kernel/models";

export function KuoliePage() {
  const posts = useStoreList<KuoliePost>("kuolie_posts");
  const trials = useStoreList<KuolieTrial>("kuolie_trials");
  const friends = useStoreList<Friendship>("kuolie_friendships");

  return (
    <AppPane appId="kuolie">
      <p className="lede">认识皮下写作者。申请先开三天试聊，双方愿意才成为好友。不自动变成对戏。</p>
      <h2>自介</h2>
      {posts.rows.map((post) => (
        <article key={post.id} className="card">
          <pre>{post.body}</pre>
        </article>
      ))}
      <h2>试聊</h2>
      {trials.rows.length === 0 ? (
        <p className="muted">还没有试聊窗。流程会在下一步接上。</p>
      ) : (
        <ul>
          {trials.rows.map((t) => (
            <li key={t.id}>
              {t.status} · 至 {t.endsAt}
            </li>
          ))}
        </ul>
      )}
      <h2>好友</h2>
      <p className="muted">{friends.rows.length} 对</p>
    </AppPane>
  );
}

export default KuoliePage;
