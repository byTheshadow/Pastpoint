import { db } from "@kernel/storage";
import type { YuexiApplication, YuexiPost } from "@kernel/models";
import { SEED_IDS } from "@kernel/seed";

const APP = "yuexi" as const;
export const YUEXI_FEED_CAP = 50;

export const yuexiData = {
  listPosts: () => db.getAll<YuexiPost>("yuexi_posts"),
  listApplications: () => db.getAll<YuexiApplication>("yuexi_applications"),
  putPost: (post: YuexiPost) => db.put(APP, "yuexi_posts", post),
  putApplication: (row: YuexiApplication) =>
    db.put(APP, "yuexi_applications", row),
  deletePost: (id: string) => db.delete(APP, "yuexi_posts", id),
  deleteApplication: (id: string) => db.delete(APP, "yuexi_applications", id),

  async capFeed() {
    const [posts, apps] = await Promise.all([this.listPosts(), this.listApplications()]);
    const keptIds = new Set(
      apps
        .filter(
          (row) =>
            row.fromWriterId === SEED_IDS.humanWriter &&
            (row.status === "trying" || row.status === "formal"),
        )
        .map((row) => row.postId),
    );
    const sorted = [...posts].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    while (sorted.length > YUEXI_FEED_CAP) {
      const oldest = sorted.find((row) => !keptIds.has(row.id));
      if (!oldest) break;
      await this.deletePost(oldest.id);
      sorted.splice(sorted.indexOf(oldest), 1);
    }
  },
};
