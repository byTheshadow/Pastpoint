import type {
  IntroFace,
  KuolieApplication,
  KuoliePost,
  KuolieTrial,
  Skin,
  TrialStatus,
  Writer,
  YuexiPost,
} from "./models";
import { db } from "./storage";
import type { ApplicationId, PostId, SkinId, TrialId, WriterId } from "./ids";
import { trialEndsAt } from "./rules";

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
};

const LAMP_SKIN: Skin = {
  id: "skn_keeper" as SkinId,
  writerId: LAMP_WRITER.id,
  name: "守灯人",
  summary: "码头信号灯的看守，记得每一班没来的船。",
  voice: "短句，像报时。",
  isMain: true,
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
  await ensureInteriorCast();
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
  await db.put("kernel", "worldbook_entries", {
    id: "wbe_global",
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

type CastCard = {
  id: string;
  cn: string;
  bio: string;
  blurb: string;
  style: string;
  boundaries: string[];
  tags: string[];
  want: string;
  onlineHint: string;
  face: IntroFace;
};

const INTRO_CAST: CastCard[] = [
  {
    id: "wtr_shen",
    cn: "沈未眠",
    bio: "写雪夜里的灯，和不肯回头的人。想找一个会留白的搭档。",
    blurb: "写雪夜里的灯，和不肯回头的人。想找一个会留白的搭档。",
    style: "长篇",
    boundaries: ["古风", "慢热"],
    tags: ["长篇", "古风", "慢热"],
    want: "会留白的搭档",
    onlineHint: "雪夜在",
    face: "berry",
  },
  {
    id: "wtr_ache",
    cn: "阿澈",
    bio: "不要热闹，要有人把句子接住。",
    blurb: "“我不要热闹，我要有人把我的句子接住。”",
    style: "短打",
    boundaries: ["现代"],
    tags: ["短打", "现代"],
    want: "接句的人",
    onlineHint: "随缘在",
    face: "letter",
  },
  {
    id: "wtr_youzi",
    cn: "柚子汽水",
    bio: "慢回，爱写天气。",
    blurb: "慢回，爱写天气。",
    style: "治愈",
    boundaries: ["治愈"],
    tags: ["治愈"],
    want: "慢慢写信的人",
    onlineHint: "白天偶尔在",
    face: "chip",
  },
  {
    id: "wtr_lin",
    cn: "Lin",
    bio: "悬疑，克制的感情线。周更两千字，不鸽。",
    blurb: "悬疑，克制的感情线。周更两千字，不鸽。",
    style: "悬疑",
    boundaries: ["双向"],
    tags: ["悬疑", "双向"],
    want: "周更搭档",
    onlineHint: "周末在",
    face: "bubble",
  },
  {
    id: "wtr_jin",
    cn: "烬",
    bio: "火灭之后才开始讲的故事。",
    blurb: "火灭之后才开始讲的故事。",
    style: "群像",
    boundaries: ["暗线"],
    tags: ["群像", "暗线"],
    want: "能收暗线的人",
    onlineHint: "深夜在",
    face: "ticket",
  },
  {
    id: "wtr_baiyu",
    cn: "白榆",
    bio: "一周三天在线，夜里更活跃。",
    blurb: "一周三天在线，夜里更活跃。",
    style: "现代",
    boundaries: ["日常"],
    tags: ["现代", "日常"],
    want: "节奏接近的人",
    onlineHint: "夜里更活跃",
    face: "bubble",
  },
  {
    id: "wtr_yun",
    cn: "云舟",
    bio: "比起剧情，更在意下一句怎么接。",
    blurb: "“比起剧情，我更在意他们下一句会怎么说。”",
    style: "对话流",
    boundaries: ["对话流"],
    tags: ["对话流"],
    want: "对话流搭档",
    onlineHint: "晚上在",
    face: "quote",
  },
  {
    id: "wtr_k",
    cn: "K",
    bio: "只写一对一。设定可以先聊，名字最后再定。",
    blurb: "只写一对一。设定可以先聊，名字最后再定。",
    style: "一对一",
    boundaries: ["设定控"],
    tags: ["一对一", "设定控"],
    want: "一对一",
    onlineHint: "不定期在",
    face: "berry",
  },
];

async function putIfMissing<T extends { id: string }>(
  store:
    | "kernel_writers"
    | "kuolie_posts"
    | "kuolie_applications"
    | "kuolie_trials"
    | "yuexi_posts",
  value: T,
) {
  const existing = await db.get<T>(store, value.id);
  if (existing) return;
  await db.put("kernel", store, value);
}

async function ensureInteriorCast() {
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

  for (const [index, card] of INTRO_CAST.entries()) {
    const writer: Writer = {
      id: card.id as WriterId,
      kind: "simulated",
      cn: card.cn,
      bio: card.bio,
      style: card.style,
      boundaries: card.boundaries,
      onlineHint: card.onlineHint,
      createdAt: `2026-12-17T0${index + 1}:00:00.000Z`,
    };
    await putIfMissing("kernel_writers", writer);
    const post: KuoliePost = {
      id: `pst_intro_${card.id.slice(4)}` as PostId,
      writerId: writer.id,
      body: card.blurb,
      want: card.want,
      createdAt: `2026-12-17T0${index + 1}:10:00.000Z`,
      blurb: card.blurb,
      cn: card.cn,
      tags: card.tags,
      face: card.face,
    };
    await putIfMissing("kuolie_posts", post);
  }

  const incoming: Array<{
    id: string;
    from: string;
    reason: string;
    status: TrialStatus;
    createdAt: string;
  }> = [
    {
      id: "kap_yun_in",
      from: "wtr_yun",
      reason: "看到你的自介，想一起写短打。",
      status: "pending",
      createdAt: "2026-12-17T09:00:00.000Z",
    },
    {
      id: "kap_baiyu_in",
      from: "wtr_baiyu",
      reason: "你的节奏很舒服。",
      status: "active",
      createdAt: "2026-12-17T09:10:00.000Z",
    },
    {
      id: "kap_k_in",
      from: "wtr_k",
      reason: "设定可能不太合。",
      status: "declined",
      createdAt: "2026-12-17T09:20:00.000Z",
    },
    {
      id: "kap_youzi_in",
      from: "wtr_youzi",
      reason: "天气适合慢慢写。",
      status: "expired",
      createdAt: "2026-12-10T09:00:00.000Z",
    },
  ];

  for (const row of incoming) {
    const application: KuolieApplication = {
      id: row.id as ApplicationId,
      fromWriterId: row.from as WriterId,
      toWriterId: SEED_IDS.humanWriter,
      postId: null,
      reason: row.reason,
      status: row.status,
      createdAt: row.createdAt,
    };
    await putIfMissing("kuolie_applications", application);
  }

  const started = "2026-12-17T09:10:00.000Z";
  const trial: KuolieTrial = {
    id: "trl_baiyu" as TrialId,
    applicationId: "kap_baiyu_in" as ApplicationId,
    writerA: "wtr_baiyu" as WriterId,
    writerB: SEED_IDS.humanWriter,
    status: "active",
    startedAt: started,
    endsAt: trialEndsAt(new Date(started)),
    lines: [
      {
        id: "tln_baiyu_1",
        writerId: "wtr_baiyu" as WriterId,
        body: "先随便聊聊，合拍再决定要不要开一场。",
        createdAt: started,
      },
    ],
  };
  await putIfMissing("kuolie_trials", trial);

  const expiredStart = "2026-12-10T09:00:00.000Z";
  await putIfMissing("kuolie_trials", {
    id: "trl_youzi" as TrialId,
    applicationId: "kap_youzi_in" as ApplicationId,
    writerA: "wtr_youzi" as WriterId,
    writerB: SEED_IDS.humanWriter,
    status: "expired",
    startedAt: expiredStart,
    endsAt: trialEndsAt(new Date(expiredStart)),
    lines: [
      {
        id: "tln_youzi_1",
        writerId: "wtr_youzi" as WriterId,
        body: "那天雾很大。这句留着，窗已经关了。",
        createdAt: expiredStart,
      },
    ],
  });
}
