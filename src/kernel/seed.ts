import type {
  IntroFace,
  KuoliePost,
  Skin,
  WorldbookBook,
  WorldbookEntry,
  Writer,
  YuexiPost,
} from "./models";
import { db } from "./storage";
import type { PostId, SkinId, WorldbookBookId, WriterId } from "./ids";

export const CORE_BOOK_ID = "wbb_core" as WorldbookBookId;

const CORE_BOOK: WorldbookBook = {
  id: CORE_BOOK_ID,
  title: "河面通例",
  enabled: true,
  scope: "global",
  color: "var(--deep)",
  createdAt: "2026-12-17T00:00:00.000Z",
};

const HUMAN_WRITER: Writer = {
  id: "wtr_human" as WriterId,
  kind: "human",
  cn: "候车人",
  bio: "一个人等下一班车。皮下慢热，戏里愿意认真接。",
  style: "细腻短打",
  boundaries: ["不控戏", "不三视", "皮上皮下分开"],
  onlineHint: "夜里在",
  createdAt: "2026-12-17T00:00:00.000Z",
};

const LAMP_WRITER: Writer = {
  id: "wtr_lamp" as WriterId,
  kind: "simulated",
  cn: "守灯人",
  bio: "在末班船码头守信号灯。扩列慢，约戏认真。",
  style: "克制、留白",
  boundaries: ["不自来熟", "不剧情杀"],
  onlineHint: "灯还亮着的时候在",
  createdAt: "2026-12-17T00:00:00.000Z",
};

const HUMAN_SKIN: Skin = {
  id: "skn_passenger" as SkinId,
  writerId: HUMAN_WRITER.id,
  name: "末班乘客",
  summary: "误点的人，手里捏着一张过期票。",
  voice: "少话，观察多。",
  isMain: true,
  background: "误点的人，手里捏着一张过期票。",
  history: "船已经走了。月台只剩雾和还没对上的时刻表。",
  extra: "少话，观察多。",
};

const LAMP_SKIN: Skin = {
  id: "skn_keeper" as SkinId,
  writerId: LAMP_WRITER.id,
  name: "守灯人",
  summary: "码头信号灯的看守，记得每一班没来的船。",
  voice: "短句，像报时。",
  isMain: true,
  background: "码头信号灯的看守。",
  history: "记得每一班没来的船。",
  extra: "短句，像报时。本人的事不要一次说完。",
  mirror: "码头信号灯的看守。记得每一班没来的船。短句，像报时。本人的事不要一次说完。",
};

const YUEXI_POST: YuexiPost = {
  id: "pst_last_boat" as PostId,
  writerId: LAMP_WRITER.id,
  skinId: LAMP_SKIN.id,
  title: "《末班船》· 码头初见",
  premise: "雾里有一盏灯还亮着。招募一位误点的乘客，对一场不赶船的戏。",
  relationWanted: "初见 / 并不急着熟",
  style: "段戏，偏留白",
  slots: 1,
  filled: false,
  createdAt: "2026-12-17T00:00:00.000Z",
};

const YUEXI_POST_OLD: YuexiPost = {
  id: "pst_last_boat_old" as PostId,
  writerId: LAMP_WRITER.id,
  skinId: LAMP_SKIN.id,
  title: "《末班船》· 旧友再遇",
  premise: "同一对皮，另一场。雾还在，但你们记得对方。初见那场的句子不要带过来。",
  relationWanted: "旧友 / 记得雾",
  style: "段戏，偏留白",
  slots: 1,
  filled: false,
  createdAt: "2026-12-17T00:30:00.000Z",
};

export async function seedIfNeeded() {
  const meta = await db.get<{ id: string; seeded: boolean }>(
    "kernel_meta",
    "seed",
  );
  if (!meta?.seeded) {
    await writeCoreSeed();
  }
  const polish = await db.get<{ id: string }>("kernel_meta", "core_polish_v1");
  if (!polish) {
    await polishCoreSeed();
    await db.put("kernel", "kernel_meta", { id: "core_polish_v1" });
  }
}

async function writeCoreSeed() {

  await db.put("kernel", "kernel_writers", HUMAN_WRITER);
  await db.put("kernel", "kernel_writers", LAMP_WRITER);
  await db.put("kernel", "kernel_skins", HUMAN_SKIN);
  await db.put("kernel", "kernel_skins", LAMP_SKIN);
  await db.put("kernel", "yuexi_posts", YUEXI_POST);
  await db.put("kernel", "yuexi_posts", YUEXI_POST_OLD);
  await db.put("kernel", "kuolie_posts", {
    id: "pst_intro_lamp",
    writerId: LAMP_WRITER.id,
    body: "【CN】守灯人\n【主皮】守灯人\n【属性】慢热 / 夜里在\n【想扩】戏友，可先试聊",
    want: "戏友",
    createdAt: "2026-12-17T00:00:00.000Z",
  });
  await db.put("kernel", "worldbook_books", CORE_BOOK);
  await db.put("kernel", "worldbook_entries", {
    id: "wbe_global",
    bookId: CORE_BOOK_ID,
    title: "单真人社区",
    content:
      "只有一个真人用户。其余写作者为 AI 模拟。皮上与皮下不混。好友关系不等于戏内关系。对戏仅 1v1。先试戏再开正式场。试聊三天。",
    enabled: true,
    scope: { kind: "global" },
    trigger: "always",
    keywords: [],
  });
  await db.put("kernel", "kernel_meta", { id: "seed", seeded: true });
}

export const SEED_IDS = {
  humanWriter: HUMAN_WRITER.id,
  lampWriter: LAMP_WRITER.id,
  humanSkin: HUMAN_SKIN.id,
  lampSkin: LAMP_SKIN.id,
  lastBoatPost: YUEXI_POST.id,
  lastBoatOldPost: YUEXI_POST_OLD.id,
};

const DEMO_FEED_POSTS = [
  "pst_intro_shen",
  "pst_intro_ache",
  "pst_intro_youzi",
  "pst_intro_lin",
  "pst_intro_jin",
  "pst_intro_baiyu",
  "pst_intro_yun",
  "pst_intro_k",
];

async function putIfMissing<T extends { id: string }>(store: "yuexi_posts", value: T) {
  const existing = await db.get<T>(store, value.id);
  if (existing) return;
  await db.put("kernel", store, value);
}

async function polishCoreSeed() {
  const coreBook = await db.get<WorldbookBook>("worldbook_books", CORE_BOOK_ID);
  if (!coreBook) await db.put("kernel", "worldbook_books", CORE_BOOK);

  const entries = await db.getAll<WorldbookEntry>("worldbook_entries");
  for (const entry of entries) {
    if (entry.bookId) continue;
    await db.put("kernel", "worldbook_entries", { ...entry, bookId: CORE_BOOK_ID });
  }

  await putIfMissing("yuexi_posts", YUEXI_POST_OLD);
  const lamp = await db.get<KuoliePost>("kuolie_posts", "pst_intro_lamp");
  if (lamp && !lamp.face) {
    await db.put("kernel", "kuolie_posts", {
      ...lamp,
      cn: "守灯人",
      face: "chip" as IntroFace,
      tags: ["慢热", "夜里在", "戏友"],
      blurb: "在末班船码头守信号灯。扩列慢，约戏认真。",
    });
  }
  for (const id of DEMO_FEED_POSTS) {
    const row = await db.get("kuolie_posts", id);
    if (row) await db.delete("kernel", "kuolie_posts", id);
  }
}
