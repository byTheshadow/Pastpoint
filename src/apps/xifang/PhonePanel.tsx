import { useEffect, useState } from "react";
import type { PlayRoom, Skin } from "@kernel/models";
import { canViewPhone, loadPhone, newPhone, savePhone, viewPhonePage, type PhoneApp, type PhonePage, type RoomPhone } from "@kernel/phone";
import { chatCompletions } from "@kernel/llm";
import { loadLlmConfig } from "@apps/settings/config";
import { createId } from "@kernel/ids";
import { SelectControl } from "../../ui/SelectControl";
import { FramePortal } from "../../ui/FramePortal";
import "./phone.css";

const apps: { id: PhoneApp; name: string; symbol: string }[] = [
  { id: "messages", name: "信息", symbol: "●" },
  { id: "notes", name: "备忘录", symbol: "≡" },
  { id: "photos", name: "照片", symbol: "▧" },
];

export function PhonePanel({ room, mine, other, onClose, onShare, initialShare }: {
  room: PlayRoom; mine: Skin; other: Skin; onClose: () => void;
  onShare: (owner: string, pageId?: string) => Promise<void>; initialShare?: { ownerSkinId: string; pageId?: string };
}) {
  const [owner, setOwner] = useState<Skin>(initialShare?.ownerSkinId === other.id ? other : mine);
  const [phone, setPhone] = useState<RoomPhone>();
  const [app, setApp] = useState<PhoneApp>();
  const [pageId, setPageId] = useState<string>();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [privatePage, setPrivatePage] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState<string>();
  const [viewed, setViewed] = useState(false);
  const [showShare, setShowShare] = useState(false);
  useEffect(() => {
    let active = true;
    setLoaded(false); setPhone(undefined); setApp(undefined); setPageId(undefined);
    setEditing(false); setPending(undefined); setViewed(false); setShowShare(false);
    void loadPhone(room, owner.id).then(p => { if (active) { setPhone(p); setLoaded(true); if (initialShare && p) { const target = p.pages.find(x => x.id === initialShare.pageId); if (target && canViewPhone(p, mine.id, target.id)) { setApp(target.app); setPageId(target.id); if (p.ownerSkinId !== mine.id) { void savePhone(room, viewPhonePage(p, mine.id, target.id), p).then(() => { if (active) { setPhone(viewPhonePage(p, mine.id, target.id)); setViewed(true); } }).catch(e => { if (active) setError(String(e)); }); } } } } })
      .catch(e => { if (active) { setError(String(e)); setLoaded(true); } });
    return () => { active = false; };
  }, [room.id, owner.id]);
  const page = phone?.pages.find(p => p.id === pageId);
  const own = owner.id === mine.id;
  async function commit(next: RoomPhone) {
    await savePhone(room, next, phone);
    setPhone(next);
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError("");
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  async function openPage(p: PhonePage) {
    if (!phone) return;
    if (!own) await commit(viewPhonePage(phone, mine.id, p.id));
    setPageId(p.id); setViewed(!own); setShowShare(false);
  }
  async function recordView() {
    if (!phone || !page) return;
    const viewer = own ? other.id : mine.id;
    await commit(viewPhonePage(phone, viewer, page.id));
    setViewed(true);
  }
  async function addPage() {
    if (!title.trim() || !body.trim() || !app) return;
    const base = phone ?? newPhone(room, owner);
    const p: PhonePage = { id: createId("page"), app, title: title.trim(), text: body.trim(), private: privatePage };
    await commit({ ...base, pages: [...base.pages, p] });
    setEditing(false); setTitle(""); setBody(""); setPageId(p.id);
  }
  async function generate() {
    const raw = await chatCompletions(await loadLlmConfig(), [
      { role: "system", content: "为虚构角色生成一条手机页面。仅输出 JSON 对象，字段 title、text、private（布尔值）。根据角色背景写简短内容，私人内容标记 private。不要编造对方已经知道的信息。" },
      { role: "user", content: JSON.stringify({ app, name: owner.name, background: owner.background ?? owner.summary, history: owner.history, extra: owner.extra }) },
    ], "phone");
    const data = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")) as Record<string, unknown>;
    if (typeof data.title !== "string" || !data.title.trim() || typeof data.text !== "string" || !data.text.trim())
      throw new Error("模型未返回有效的页面，请重试。");
    const p: PhonePage = { id: createId("page"), app: app!, title: data.title.slice(0, 80), text: data.text.slice(0, 1500), private: data.private !== false };
    const base = phone ?? newPhone(room, owner);
    await commit({ ...base, pages: [...base.pages, p] });
    // The generation result remains private until an explicit access decision.
  }
  async function grant() {
    if (!phone || !pending) return;
    const viewer = own ? other.id : mine.id;
    const grants = phone.grants.filter(g => g.viewerSkinId !== viewer);
    const ids = phone.grants.find(g => g.viewerSkinId === viewer)?.pageIds ?? [];
    await commit({ ...phone, grants: [...grants, { viewerSkinId: viewer, pageIds: [...new Set([...ids, pending])] }] });
    setPageId(pending); setPending(undefined); setViewed(false);
  }
  async function revoke() {
    if (!phone || !page) return;
    const viewer = own ? other.id : mine.id;
    await commit({ ...phone, grants: phone.grants.map(g => g.viewerSkinId === viewer
      ? { ...g, pageIds: g.pageIds.filter(id => id !== page.id) } : g) });
    setShowShare(false);
  }
  async function requestOther() {
    if (!phone || !pending) return;
    const raw = await chatCompletions(await loadLlmConfig(), [
      { role: "system", content: "你为虚构角色判断是否同意对方查看指定手机页面。依据角色性格、当前关系和隐私边界自主决定。仅输出 JSON {\"consent\":true或false,\"reason\":\"简短的戏内理由\"}。未明确同意时拒绝。" },
      { role: "user", content: JSON.stringify({ name: owner.name, background: owner.background ?? owner.summary, history: owner.history, extra: owner.extra, relation: room.relation }) },
    ], "phone-consent");
    const data = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")) as { consent?: boolean; reason?: string };
    if (data.consent !== true) { setPending(undefined); setError(data.reason || "对方暂未同意展示。"); return; }
    const grants = phone.grants.filter(g => g.viewerSkinId !== mine.id);
    const ids = phone.grants.find(g => g.viewerSkinId === mine.id)?.pageIds ?? [];
    await commit({ ...phone, grants: [...grants, { viewerSkinId: mine.id, pageIds: [...new Set([...ids, pending])] }] });
    setPending(undefined); setError(data.reason || "对方同意展示这一页。请点击页面查看。");
  }
  const viewer = own ? other.id : mine.id;
  return <FramePortal><div className="phone-overlay" onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <section className="phone-panel" role="dialog" aria-modal="true" aria-label="虚拟手机">
      <header className="phone-toolbar">
        <SelectControl aria-label="选择手机持有者" value={owner.id} disabled={busy} onChange={e => setOwner(e.target.value === mine.id ? mine : other)}>
          <option value={mine.id}>{mine.name}的手机</option><option value={other.id}>{other.name}的手机</option>
        </SelectControl>
        <button onClick={onClose} disabled={busy}>关闭</button>
      </header>
      <div className="phone-device"><div className="phone-screen">
        <div className="phone-status"><span>{new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false })}</span><i /><span>● ▰</span></div>
        {!loaded ? <p>正在打开…</p> : page && app ? <>
          <button className="phone-back" onClick={() => { setPageId(undefined); setShowShare(false); }}>‹ 返回列表</button>
          {canViewPhone(phone!, viewer, page.id) || own ? <>
            <article className={"phone-detail phone-" + app}><small>{apps.find(a => a.id === app)?.name}</small><h3>{page.title}</h3><p>{page.text}</p></article>
            {own ? <button onClick={() => setShowShare(!showShare)}>展示与授权</button> :
              <><button disabled={busy || viewed} onClick={() => void run(recordView)}>{viewed ? "已记录查看" : "查看并记录"}</button>
              <button disabled={busy || room.status !== "open"} onClick={() => void run(async () => {
                await onShare(owner.id, page.id); onClose();
              })}>将已获同意的页面展示到对戏</button></>}
            {showShare ? <div className="phone-actions">
              <button disabled={busy} onClick={() => { setPending(page.id); setShowShare(false); }}>请求对方查看此页</button>
              <button disabled={busy} onClick={() => void run(async () => {
                const base = phone!;
                const grants = base.grants.filter(g => g.viewerSkinId !== other.id);
                const ids = base.grants.find(g => g.viewerSkinId === other.id)?.pageIds ?? [];
                await commit({ ...base, grants: [...grants, { viewerSkinId: other.id, pageIds: [...new Set([...ids, page.id])] }] });
                setShowShare(false); setError("已授权对方查看这一页。");
              })}>同意对方查看此页</button>
              <button disabled={busy || room.status !== "open"} onClick={() => void run(async () => {
                const base = phone!;
                const grants = base.grants.filter(g => g.viewerSkinId !== other.id);
                const ids = base.grants.find(g => g.viewerSkinId === other.id)?.pageIds ?? [];
                await commit({ ...base, grants: [...grants, { viewerSkinId: other.id, pageIds: [...new Set([...ids, page.id])] }] });
                await onShare(owner.id, page.id); onClose();
              })}>展示此页到对戏</button>
              <button disabled={busy} onClick={() => void run(revoke)}>收回此页权限</button>
              <button disabled={busy} onClick={() => void run(recordView)}>记录对方已查看</button>
            </div> : null}
          </> : <p>这一页尚未授权。</p>}
        </> : app ? <>
          <button className="phone-back" onClick={() => { setApp(undefined); setEditing(false); }}>‹ 主屏幕</button>
          <h2>{apps.find(a => a.id === app)?.name}</h2>
          {phone?.pages.filter(p => p.app === app).map(p => <button className="phone-row" key={p.id} onClick={() => {
            if (own || canViewPhone(phone, mine.id, p.id)) void run(() => openPage(p)); else setPending(p.id);
          }}>{own || canViewPhone(phone, mine.id, p.id) ? p.title : "未开放的页面"}</button>)}
          {editing ? <form className="phone-form" onSubmit={e => { e.preventDefault(); void run(addPage); }}>
            <input placeholder="标题" value={title} onChange={e => setTitle(e.target.value)} />
            <textarea placeholder="文字内容或照片描述" value={body} onChange={e => setBody(e.target.value)} />
            <label><input type="checkbox" checked={privatePage} onChange={e => setPrivatePage(e.target.checked)} /> 私人内容</label>
            <button disabled={busy || !title.trim() || !body.trim()}>保存</button>
          </form> : <>
            {own ? <button disabled={room.status !== "open"} onClick={() => setEditing(true)}>添加页面</button> :
              <button disabled={busy || room.status !== "open"} onClick={() => void run(generate)}>生成并保存一页</button>}
          </>}
        </> : <div className="phone-home"><h2>{owner.name}的手机</h2><div className="phone-grid">
          {own && phone ? <button disabled={busy || room.status !== "open"} onClick={() => void run(async () => { await onShare(owner.id); onClose(); })}>递出手机</button> : null}
          {apps.map(a => <button key={a.id} onClick={() => setApp(a.id)}><i className={"phone-icon " + a.id}>{a.symbol}</i>{a.name}</button>)}
        </div></div>}
        <div className="phone-homebar" />
      </div></div>
      {pending ? <div className="phone-consent" role="alertdialog" aria-label="查看权限">
        <p>{own ? "是否同意对方查看这一页？" : "请求角色同意查看这一页？"}</p>
        <button disabled={busy} onClick={() => setPending(undefined)}>取消</button>
        <button disabled={busy} onClick={() => void run(own ? grant : requestOther)}>{own ? "同意" : "请求同意"}</button>
      </div> : null}
      {error ? <p role="status">{error}</p> : null}
    </section>
  </div></FramePortal>;
}
