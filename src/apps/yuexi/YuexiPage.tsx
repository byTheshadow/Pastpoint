import { AppPane } from "@apps/_shared/AppPane";
import { useStoreList } from "@apps/_shared/useStore";
import type { YuexiApplication, YuexiPost } from "@kernel/models";
import { Link } from "react-router-dom";

export function YuexiPage() {
  const posts = useStoreList<YuexiPost>("yuexi_posts");
  const apps = useStoreList<YuexiApplication>("yuexi_applications");

  return (
    <AppPane appId="yuexi">
      <p className="lede">用皮找 1v1 戏搭子。先试戏，双方愿意再开正式的一场。不是皮下好友窗。</p>
      {posts.rows.map((post) => (
        <article key={post.id} className="card">
          <h3>{post.title}</h3>
          <p>{post.premise}</p>
          <p className="muted">
            关系：{post.relationWanted} · {post.style} · 席位 {post.slots}（1v1）
            {post.filled ? " · 已满" : ""}
          </p>
          <Link to="/xifang">去对戏（先试戏）</Link>
        </article>
      ))}
      <h2>应戏申请</h2>
      <p className="muted">{apps.rows.length} 条</p>
    </AppPane>
  );
}

export default YuexiPage;
