import { Link, Outlet, useLocation } from "react-router-dom";
import { APP_LABELS, type AppId } from "@kernel/apps";

export function AppShell() {
  const location = useLocation();
  const isHome = location.pathname === "/";

  if (isHome) {
    return <Outlet />;
  }

  const id = location.pathname.slice(1) as AppId;

  return (
    <div className="app-frame">
      <header className="app-chrome">
        <Link className="back-river" to="/">
          回河面
        </Link>
        <span className="app-chrome-title">{APP_LABELS[id] ?? ""}</span>
      </header>
      <main className="app-body">
        <Outlet />
      </main>
    </div>
  );
}
