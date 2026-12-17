import { db } from "@kernel/storage";
import type { YuexiApplication, YuexiPost } from "@kernel/models";

const APP = "yuexi" as const;

export const yuexiData = {
  listPosts: () => db.getAll<YuexiPost>("yuexi_posts"),
  listApplications: () => db.getAll<YuexiApplication>("yuexi_applications"),
  putPost: (post: YuexiPost) => db.put(APP, "yuexi_posts", post),
  putApplication: (row: YuexiApplication) =>
    db.put(APP, "yuexi_applications", row),
};
