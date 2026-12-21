import { db } from "@kernel/storage";
import type { Friendship, KuolieApplication, KuoliePost, KuolieTrial } from "@kernel/models";

const APP = "kuolie" as const;

export const kuolieData = {
  listPosts: () => db.getAll<KuoliePost>("kuolie_posts"),
  listTrials: () => db.getAll<KuolieTrial>("kuolie_trials"),
  listFriendships: () => db.getAll<Friendship>("kuolie_friendships"),
  listApplications: () => db.getAll<KuolieApplication>("kuolie_applications"),
  putPost: (post: KuoliePost) => db.put(APP, "kuolie_posts", post),
  deletePost: (id: string) => db.delete(APP, "kuolie_posts", id),
  putTrial: (trial: KuolieTrial) => db.put(APP, "kuolie_trials", trial),
  deleteTrial: (id: string) => db.delete(APP, "kuolie_trials", id),
  putFriendship: (row: Friendship) => db.put(APP, "kuolie_friendships", row),
  putApplication: (row: KuolieApplication) =>
    db.put(APP, "kuolie_applications", row),
  deleteApplication: (id: string) => db.delete(APP, "kuolie_applications", id),
};
