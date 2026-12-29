import { useEffect } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import type { AppId } from "@kernel/apps";
import { applyHomeSkin, hydrateHomeSkin, readHomeSkin } from "@kernel/theme";
import { GlassIcon, type GlassIconName } from "../ui/GlassIcon";
import { PaperDefs } from "../ui/PaperDefs";

const BACK_ICON: Partial<Record<AppId, GlassIconName>> = {
  kuolie: "mail",
  yuexi: "play",
  xifang: "chat",
  messages: "bell",
  me: "user",
  worldbook: "file",
  memory: "file",
  prompts: "file",
  xilu: "file",
  settings: "half",
};

export function AppShell() {
  const location = useLocation();
  const isHome = location.pathname === "/";

  useEffect(() => {
    applyHomeSkin(readHomeSkin());
    void hydrateHomeSkin();
  }, []);

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const html = document.documentElement;
    if (isHome) {
      const paper = getComputedStyle(html).getPropertyValue("--hc-paper").trim() || "#f4f7fd";
      meta?.setAttribute("content", paper);
      html.classList.add("home-paper");
      return () => {
        html.classList.remove("home-paper");
        meta?.setAttribute("content", "#02040a");
      };
    }
    html.classList.remove("home-paper");
    const bg = getComputedStyle(html).getPropertyValue("--bg").trim()
      || getComputedStyle(html).getPropertyValue("--hc-paper").trim()
      || "#f5f7fa";
    meta?.setAttribute("content", bg);
    return () => {
      meta?.setAttribute("content", "#02040a");
    };
  }, [isHome]);

  if (isHome) {
    return <Outlet />;
  }

  const id = location.pathname.split("/").filter(Boolean)[0] as AppId;
  const icon = BACK_ICON[id];

  return (
    <div className="app-frame" data-theme="paper" data-frame="phone">
      <PaperDefs />
      {!/^\/xifang\/[^/]+/.test(location.pathname) ? <Link className="quiet-back" to="/" aria-label="返回主页">
        {icon ? (
          <span className="icw quiet">
            <GlassIcon name={icon} size={22} />
          </span>
        ) : (
          <span aria-hidden="true">‹</span>
        )}
        <span>返回主页</span>
      </Link> : null}
      <main className="app-body" key={location.pathname}>
        <Outlet />
      </main>
    </div>
  );
}
