/**
 * 子应用目录。新增功能：在这里登记一项，再加 `src/apps/<id>`、路由和自己的数据仓。
 * 河面默认用雪花；只有少数主入口才用大图标。
 */
export const APP_IDS = [
  "home",
  "kuolie",
  "yuexi",
  "xifang",
  "xilu",
  "messages",
  "me",
  "worldbook",
  "memory",
  "prompts",
  "settings",
] as const;

export type AppId = (typeof APP_IDS)[number];

export type RiverRole = "dock" | "flake" | "chrome" | "none";

export type LauncherIcon = { kind: "png"; src: string };

export type SubAppManifest = {
  id: Exclude<AppId, "home">;
  path: string;
  /** 给用户看的名字，可以改，id 保持稳定。 */
  label: string;
  river: RiverRole;
  offset: number;
  icon?: LauncherIcon;
};

export const SUB_APPS: SubAppManifest[] = [
  {
    id: "kuolie",
    path: "/kuolie",
    label: "扩列",
    river: "dock",
    offset: -0.42,
    icon: { kind: "png", src: "./icons/kuolie.png" },
  },
  {
    id: "yuexi",
    path: "/yuexi",
    label: "约戏",
    river: "dock",
    offset: 0.38,
    icon: { kind: "png", src: "./icons/yuexi.png" },
  },
  {
    id: "me",
    path: "/me",
    label: "我的",
    river: "dock",
    offset: -0.18,
    icon: { kind: "png", src: "./icons/me.png" },
  },
  { id: "xifang", path: "/xifang", label: "对戏", river: "flake", offset: 0.22 },
  { id: "xilu", path: "/xilu", label: "戏录", river: "flake", offset: -0.5 },
  { id: "messages", path: "/messages", label: "来信", river: "none", offset: 0 },
  { id: "worldbook", path: "/worldbook", label: "设定集", river: "flake", offset: -0.08 },
  { id: "memory", path: "/memory", label: "记忆", river: "flake", offset: 0.08 },
  { id: "prompts", path: "/prompts", label: "提示词", river: "none", offset: 0 },
  {
    id: "settings",
    path: "/settings",
    label: "设置",
    river: "chrome",
    offset: 0,
    icon: { kind: "png", src: "./icons/settings.png" },
  },
];

export const APP_LABELS: Record<AppId, string> = {
  home: "河面",
  ...Object.fromEntries(SUB_APPS.map((app) => [app.id, app.label])),
} as Record<AppId, string>;

export const DOCK_APPS = SUB_APPS.filter((app) => app.river === "dock");
export const FLAKE_APPS = SUB_APPS.filter((app) => app.river === "flake");
export const CHROME_APPS = SUB_APPS.filter((app) => app.river === "chrome");
