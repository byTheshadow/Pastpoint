import { useEffect, useState } from "react";
import type { PlayRoom, Skin, RoomMessage } from "@kernel/models";
import { canViewPhone, canUnlockPhone, setPhoneAccess, loadPhone, newPhone, savePhone, viewPhonePage, type PhoneApp, type PhonePage, type RoomPhone } from "@kernel/phone";
import { chatCompletions } from "@kernel/llm";
import { loadLlmConfig } from "@apps/settings/config";
import { characterPhoneContext } from "./play";
import { createId } from "@kernel/ids";
import { SelectControl } from "../../ui/SelectControl";
import { FramePortal } from "../../ui/FramePortal";
import { PhonePageVisual, PhoneStatus } from "./PhoneVisual";
import "./phone.css";

const apps: { id: PhoneApp; name: string }[] = [{ id: "messages", name: "信息" }, { id: "notes", name: "备忘录" }, { id: "photos", name: "照片" }];
function PhoneIcon({ app }: { app: PhoneApp }) {
  if (app === "notes") return <svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="11" fill="#fffdf5"/><path d="M0 11Q0 0 11 0h26q11 0 11 11v3H0z" fill="#f5c847"/><path d="M11 23h26M11 30h26M11 37h18" stroke="#b8b9b5" strokeWidth="1.8" strokeLinecap="round"/></svg>;
  if (app === "messages") return <svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="11" fill="#26c75b"/><path d="M37 22c0 7.2-6.1 12.4-13.4 12.4-1.8 0-3.4-.3-5-.9l-7.2 3 2.2-6.1C11.5 28.1 10 25.3 10 22c0-7 6-12.6 13.5-12.6S37 15 37 22z" fill="white"/></svg>;
  return <svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="11" fill="#fff"/>{["#ec6471","#f18a44","#edbd38","#a7c64a","#4ebc82","#44b9c2","#568cde","#8569cd","#bc68b6","#e76b93"].map((color, i) => <ellipse key={color} cx="24" cy="15" rx="4.6" ry="9" fill={color} opacity=".86" transform={"rotate(" + i * 36 + " 24 24)"}/>)}</svg>;
}
function LockIcon() { return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>; }

export function PhonePanel({ room, mine, other, onClose, onShare, onRequestUnlock, initialShare, messages, onOperate }: {
  room: PlayRoom; mine: Skin; other: Skin; messages: RoomMessage[]; onClose: () => void;
  onOperate: () => Promise<void>; onShare: (owner: string, pageId?: string) => Promise<void>; onRequestUnlock: () => Promise<void>; initialShare?: { ownerSkinId: string; pageId?: string };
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
  const [manageAccess, setManageAccess] = useState(false);
  const [guide, setGuide] = useState(false);
  const [editId, setEditId] = useState<string>();
  useEffect(() => {
    if (owner.id !== mine.id) return;
    try { if (!localStorage.getItem("phone-guide-v1")) setGuide(true); } catch { setGuide(true); }
  }, [owner.id, mine.id]);
  function dismissGuide() {
    setGuide(false);
    try { localStorage.setItem("phone-guide-v1", "1"); } catch { /* storage unavailable */ }
  }
  useEffect(() => {
    let active = true;
    setLoaded(false); setPhone(undefined); setApp(undefined); setPageId(undefined);
    setEditing(false); setEditId(undefined); setPending(undefined); setViewed(false); setShowShare(false); setManageAccess(false); setError("");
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
    const pages = editId ? base.pages.map(row => row.id === editId ? { ...p, id: editId } : row) : [...base.pages, p];
    const grants = editId ? base.grants.map(g => ({ ...g, pageIds: g.pageIds.filter(id => id !== editId) })) : base.grants;
    await commit({ ...base, pages, grants });
    setEditing(false); setTitle(""); setBody(""); setPageId(editId ?? p.id); setEditId(undefined);
  }
  async function generate() {
    const context = await characterPhoneContext(room);
    const raw = await chatCompletions(await loadLlmConfig(), [
      ...context,
      { role: "user", content: "为你扮演的角色新增一条手机页面。依据完整人设、适用世界书、当前幕和本场记忆，保持剧情连续。仅输出 JSON 对象，字段 title、text、private（布尔值）。私人内容标记 private。不要把皮下信息写进页面，也不要编造对方已知的信息。\n" + JSON.stringify({ app, existingPages: phone?.pages ?? [] }) },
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
    const requestedPage = phone.pages.find(p => p.id === pending);
    if (!requestedPage) throw new Error("页面不存在。");
    const raw = await chatCompletions(await loadLlmConfig(), [
      { role: "system", content: "你为虚构角色判断是否同意对方查看指定手机页面。依据角色性格、当前关系和隐私边界自主决定。仅输出 JSON {\"consent\":true或false,\"reason\":\"简短的戏内理由\"}。未明确同意时拒绝。" },
      { role: "user", content: JSON.stringify({ name: owner.name, background: owner.background ?? owner.summary, history: owner.history, extra: owner.extra, relation: room.relation, requester: mine.name, requestedPage, recentScene: messages.filter(m => m.roomId === room.id && m.layer === "in-character").slice(-12).map(m => ({ speaker: m.skinId, text: m.body })) }) },
    ], "phone-consent");
    const data = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")) as { consent?: boolean; reason?: string };
    if (data.consent !== true) { setPending(undefined); setError(data.reason || "对方暂未同意展示。"); return; }
    const grants = phone.grants.filter(g => g.viewerSkinId !== mine.id);
    const ids = phone.grants.find(g => g.viewerSkinId === mine.id)?.pageIds ?? [];
    await commit({ ...phone, grants: [...grants, { viewerSkinId: mine.id, pageIds: [...new Set([...ids, pending])] }] });
    setPending(undefined); setError(data.reason || "对方已同意查看。");
  }
  const viewer = own ? other.id : mine.id;
  return <FramePortal><div className="phone-overlay" onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <section className="phone-panel" role="dialog" aria-modal="true" aria-label="虚拟手机">
      <header className="phone-toolbar">
        <SelectControl aria-label="选择手机持有者" value={owner.id} disabled={busy} onChange={e => setOwner(e.target.value === mine.id ? mine : other)}>
          <option value={mine.id}>我的手机</option><option value={other.id}>对方的手机</option>
        </SelectControl>
        <button className="phone-close" onClick={onClose} disabled={busy} aria-label="关闭虚拟手机"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
      </header>
      <div className="phone-device"><div className="phone-screen">
        <PhoneStatus/>
        <div className="phone-content">{!loaded ? <p>正在打开…</p> : page && app ? <>
          <button className="phone-back" onClick={() => { setPageId(undefined); setShowShare(false); }}>‹ 返回列表</button>
          {canViewPhone(phone!, viewer, page.id) || own ? <>
            <PhonePageVisual page={page}/>
            {own && room.status === "open" ? <div className="phone-page-controls">
              <button onClick={() => { setEditId(page.id); setTitle(page.title); setBody(page.text); setPrivatePage(page.private); setPageId(undefined); setEditing(true); }}>编辑此页</button>
              <button onClick={() => void run(async () => {
                if (!window.confirm("删除此页并收回查看权限？")) return;
                await commit({ ...phone!, pages: phone!.pages.filter(p => p.id !== page.id), grants: phone!.grants.map(g => ({ ...g, pageIds: g.pageIds.filter(id => id !== page.id) })) });
                setPageId(undefined); setShowShare(false);
              })}>删除此页</button>
            </div> : null}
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
        </> : !own && !canUnlockPhone(phone, mine.id) ? <div className="phone-lock"><LockIcon/><div className="phone-lock-time">{new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false })}</div><div className="phone-lock-date">{new Date().toLocaleDateString("zh-CN", { month: "long", day: "numeric", weekday: "long" })}</div><p className="phone-lock-hint">等待持有人同意查看</p><button disabled={busy || room.status !== "open"} onClick={() => void run(async () => {
          await onRequestUnlock();
          const updated = await loadPhone(room, owner.id);
          setPhone(updated);
          if (!canUnlockPhone(updated, mine.id)) setError("对方暂未同意查看手机。");
        })}>请求查看手机</button></div> : app ? <>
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
            <button type="button" onClick={() => { setEditing(false); setEditId(undefined); setTitle(""); setBody(""); }}>取消</button>
          </form> : <>
            {own ? <button disabled={room.status !== "open"} onClick={() => { setEditId(undefined); setTitle(""); setBody(""); setPrivatePage(true); setEditing(true); }}>添加页面</button> :
              <button disabled={busy || room.status !== "open"} onClick={() => void run(generate)}>生成并保存一页</button>}
          </>}
        </> : <div className="phone-home"><div className="phone-grid">{apps.map(a => <button key={a.id} onClick={() => setApp(a.id)}><span className="phone-icon"><PhoneIcon app={a.id}/></span>{a.name}</button>)}</div>{own ? <div className="phone-home-actions"><button disabled={busy || room.status !== "open"} onClick={() => void run(async () => { const base = phone ?? newPhone(room, owner); await commit(setPhoneAccess(base, other.id, true)); await onShare(owner.id); onClose(); })}>递出手机</button>{canUnlockPhone(phone, other.id) ? <button disabled={busy || room.status !== "open"} onClick={() => void run(async () => { await onOperate(); onClose(); })}>请对方操作手机</button> : null}<button onClick={() => setManageAccess(!manageAccess)}>管理查看权限</button>{manageAccess ? <button disabled={busy || room.status !== "open"} onClick={() => void run(async () => { const base = phone ?? newPhone(room, owner); await commit(setPhoneAccess(base, other.id, !canUnlockPhone(base, other.id))); })}>{canUnlockPhone(phone, other.id) ? "收回手机解锁权限" : "允许对方解锁手机"}</button> : null}</div> : null}</div>}</div>
        <div className="phone-homebar" />
      </div></div>
      {guide ? <div className="phone-consent" role="alertdialog" aria-label="手机使用提示">
        <strong>你的角色手机</strong>
        <p>打开信息、备忘录或照片，可添加、编辑和删除页面。递出手机只允许对方解锁，展示内容前可单独授权页面。你可随时收回权限，开启新一幕时权限自动收回。</p>
        <p>递出后可请对方操作手机，角色会自行选择查看授权页、请求查看或归还。</p>
        <button onClick={dismissGuide}>知道了</button>
      </div> : null}
      {pending ? <div className="phone-consent" role="alertdialog" aria-label="查看权限">
        <p>{own ? "是否同意对方查看这一页？" : "请求角色同意查看这一页？"}</p>
        <button disabled={busy} onClick={() => setPending(undefined)}>取消</button>
        <button disabled={busy} onClick={() => void run(own ? grant : requestOther)}>{own ? "同意" : "请求同意"}</button>
      </div> : null}
      {error ? <p role="status">{error}</p> : null}
    </section>
  </div></FramePortal>;
}
