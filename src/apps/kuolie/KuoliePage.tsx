import { changeTrialHistory } from "@kernel/memoryConsolidation";
import { db } from "@kernel/storage";
import {
  useEffect,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AppPane } from "@apps/_shared/AppPane";
import { useStoreList } from "@apps/_shared/useStore";
import { createId } from "@kernel/ids";
import type { ApplicationId, PostId } from "@kernel/ids";
import type {
  Friendship,
  KuolieApplication,
  KuoliePost,
  KuolieTrial,
  MeProfile,
  TrialLine,
  TrialStatus,
  Writer,
} from "@kernel/models";
import { SEED_IDS } from "@kernel/seed";
import { LlmError } from "@kernel/llm";
import { ChevronLeft, Quote, RotateCcw, Send, Sparkles, Trash2, X } from "../../ui/icons";
import { FramePortal } from "../../ui/FramePortal";
import { Modal, PaperToast, type ModalSpec } from "../../ui/Modal";
import { Face } from "../../ui/Face";
import { Sheet } from "../../ui/Sheet";
import { NameCard } from "./NameCard";
import { emptyPhotos, meData, plazaAvatarOf, PROFILE_ID } from "@apps/me/data";
import { kuolieData } from "./data";
import { FACE_IDS, FACE_REGISTRY, resolveFace, type FaceLayout } from "./faces";
import {
  capKuolieFeed,
  generateKuolieBatch,
  NOTICE_ID_CAP,
  pruneKuolieRecords,
  replyToTrial,
  rerollTrialLine,
} from "./generate";
import {
  acceptApplication,
  autoAcceptIfSimulated,
  convertToFriend,
  isTrialDue,
  isTrialWritable,
} from "./flow";
import { KlIcon } from "./KuolieIcons";

const MOTIONS = ["tilt-up", "slide-left", "zoom-3d", "stack-unfold"] as const;
const KL_MARQUEE = "SIGNAL / OPEN CHANNEL / PASTPOINT / KUOLIE / ";
const GROUPS: TrialStatus[] = ["pending", "active", "converted", "declined", "expired"];
const GROUP_LABEL: Record<TrialStatus, string> = {
  pending: "待回应",
  active: "已接受试聊",
  converted: "已成为好友",
  declined: "已拒绝",
  expired: "已过期",
};

export function KuoliePage() {
  const posts = useStoreList<KuoliePost>("kuolie_posts");
  const applications = useStoreList<KuolieApplication>("kuolie_applications");
  const trials = useStoreList<KuolieTrial>("kuolie_trials");
  const friends = useStoreList<Friendship>("kuolie_friendships");
  const writers = useStoreList<Writer>("kernel_writers");
  const profiles = useStoreList<MeProfile>("me_profile");
  const [params, setParams] = useSearchParams();
  const ties = params.get("pane") === "ties";
  const [selected, setSelected] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [openTrialId, setOpenTrialId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [composeOpen, setComposeOpen] = useState(false);
  const [cardWriterId, setCardWriterId] = useState<string | null>(null);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [statusLine, setStatusLine] = useState<string | null>(null);
  const [quote, setQuote] = useState<{
    body: string;
    writerId: TrialLine["writerId"];
    name: string;
  } | null>(null);
  const [trialErr, setTrialErr] = useState<string | null>(null);
  const [openActsId, setOpenActsId] = useState<string | null>(null);
  const [clock, setClock] = useState(Date.now);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const ordered = [...posts.rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const writerOf = (id: string) => writers.rows.find((row) => row.id === id);
  const nameOf = (id: string) => writerOf(id)?.cn ?? "写作者";
  const openTrial = trials.rows.find((row) => row.id === openTrialId) ?? null;
  const trialOpen = openTrial ? isTrialWritable(openTrial) : false;

  useEffect(() => {
    void capKuolieFeed()
      .then(() => pruneKuolieRecords())
      .then(() => {
        posts.reload();
        writers.reload();
        applications.reload();
        trials.reload();
      })
      .catch((err) => {
        setFeedError(err instanceof Error ? err.message : String(err));
      });
    // 进扩列时封顶 feed、剪掉过期/婉拒申请。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 1900);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (!trialErr) return;
    const id = window.setTimeout(() => setTrialErr(null), 5000);
    return () => window.clearTimeout(id);
  }, [trialErr]);

  useEffect(() => {
    setOpenActsId(null);
  }, [openTrialId]);

  useEffect(() => {
    function hide(event: PointerEvent) {
      const node = event.target as HTMLElement | null;
      if (node?.closest(".bubble") || node?.closest(".trial-msg-acts")) return;
      setOpenActsId(null);
    }
    window.addEventListener("pointerdown", hide);
    return () => window.removeEventListener("pointerdown", hide);
  }, []);

  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape" || modal) return;
      setOpenTrialId(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal]);

  function ping(text: string) {
    setToast(text);
  }

  const meProfile = profiles.rows.find((row) => row.id === PROFILE_ID);
  const promptedTrialIds = meProfile?.promptedTrialIds ?? [];
  const plazaSrc = plazaAvatarOf(meProfile);
  const plazaNick = meProfile?.nick || nameOf(SEED_IDS.humanWriter);

  async function patchProfile(patch: Partial<MeProfile>) {
    const current = (await meData.get()) ?? {
      id: PROFILE_ID,
      nick: "",
      signature: "",
      photos: emptyPhotos(),
      dismissedAppNoticeIds: [],
      promptedTrialIds: [],
    };
    await meData.put({ ...current, ...patch });
    profiles.reload();
  }

  async function submitApplication(post: KuoliePost, reason: string) {
    const existing = await kuolieData.listApplications();
    const dup = existing.find(
      (row) =>
        row.fromWriterId === SEED_IDS.humanWriter &&
        row.toWriterId === post.writerId &&
        (row.status === "pending" || row.status === "active"),
    );
    if (dup) {
      ping("已经投过这一位了，去往来看看");
      return;
    }
    const application: KuolieApplication = {
      id: createId<ApplicationId>("kap"),
      fromWriterId: SEED_IDS.humanWriter,
      toWriterId: post.writerId,
      postId: post.id,
      reason,
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    await kuolieData.putApplication(application);
    const accepted = await autoAcceptIfSimulated(application, writers.rows);
    applications.reload();
    trials.reload();
    ping(accepted ? "已投出 · 对方已接受试聊" : "已投出 · 可在往来里查看");
  }

  function openApply(post: KuoliePost) {
    if (post.writerId === SEED_IDS.humanWriter) return;
    const card = present(post, writerOf(post.writerId));
    setModal({
      icon: "mail",
      title: "投递申请",
      summary: `写给 ${card.cn} 的一句话。对方接受后才会开始试聊。`,
      placeholder: "说说你想和 TA 写什么…",
      confirmLabel: "投出",
      cancelLabel: "取消",
      onConfirm: async (reason) => {
        setBusy(true);
        try {
          await submitApplication(post, reason);
        } finally {
          setBusy(false);
        }
      },
    });
  }

  function openProfile(post: KuoliePost) {
    openWriterCard(post.writerId);
  }

  function openWriterCard(writerId: string) {
    if (writerId === SEED_IDS.humanWriter) return;
    setCardWriterId(writerId);
  }

  async function refreshFeed() {
    setBusy(true);
    setFeedError(null);
    setStatusLine("正在书写…");
    try {
      await generateKuolieBatch();
      posts.reload();
      writers.reload();
      ping("已写入新的自介");
    } catch (err) {
      const message =
        err instanceof LlmError
          ? err.message
          : err instanceof Error
            ? err.message
            : String(err);
      setFeedError(message);
    } finally {
      setBusy(false);
      setStatusLine(null);
    }
  }

  async function accept(row: KuolieApplication) {
    setBusy(true);
    try {
      await acceptApplication(row);
      applications.reload();
      trials.reload();
      ping("已接受，试聊已打开");
    } catch (err) {
      ping(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function decline(row: KuolieApplication) {
    try {
      await kuolieData.putApplication({ ...row, status: "declined" });
      await pruneKuolieRecords();
      applications.reload();
      ping("已婉拒");
    } catch (err) {
      ping(err instanceof Error ? err.message : String(err));
    }
  }

  async function markTrialPrompted(trialId: string) {
    const ids = [...new Set([...promptedTrialIds, trialId])].slice(-NOTICE_ID_CAP);
    await patchProfile({ promptedTrialIds: ids });
  }

  function confirmFriends(trial: KuolieTrial, fromExpiry = false) {
    const due = fromExpiry || isTrialDue(trial) || trial.status === "expired";
    setModal({
      icon: "user",
      title: due ? "试聊到期了。成为好友？" : "成为好友",
      summary: due
        ? "第三天到了。确认后试聊窗口会关掉；婉拒则关窗并过期。好友只表示愿意继续往来。戏内关系在正式聊天窗内讨论。"
        : "确认后试聊窗口会关掉。好友只表示愿意继续往来。戏内关系在正式聊天窗内讨论。",
      confirmLabel: "确认成为好友",
      cancelLabel: due ? "婉拒并过期" : "取消",
      onCancel: due
        ? async () => {
            await declineExpiry(trial);
          }
        : undefined,
      onConfirm: async () => {
        setBusy(true);
        try {
          await convertToFriend(trial);
          await markTrialPrompted(trial.id);
          applications.reload();
          trials.reload();
          friends.reload();
          setOpenTrialId(null);
          ping("已成为好友。好友不等于戏里的关系。");
        } catch (err) {
          ping(err instanceof Error ? err.message : String(err));
          throw err;
        } finally {
          setBusy(false);
        }
      },
    });
  }

  async function declineExpiry(trial: KuolieTrial) {
    setBusy(true);
    try {
      const apps = await kuolieData.listApplications();
      const application = apps.find((row) => row.id === trial.applicationId);
      await db.atomic("kuolie", [
        { store: "kuolie_trials", put: { ...trial, status: "expired" } },
        ...(application?.status === "active" ? [{ store: "kuolie_applications" as const, put: { ...application, status: "expired" } }] : []),
      ], undefined, { store: "kuolie_trials", id: trial.id, value: trial });
      await markTrialPrompted(trial.id);
      await pruneKuolieRecords();
      applications.reload();
      trials.reload();
      ping("已过期。");
    } catch (err) {
      ping(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function persistUserLine() {
    const text = draft.trim();
    if (!openTrial || !text || busy || generating) return;
    if (!isTrialWritable(openTrial)) {
      noteTrial("窗已经合上，这句话发不出去。");
      return;
    }
    setBusy(true);
    setTrialErr(null);
    const line: TrialLine = {
      id: createId("tln"),
      writerId: SEED_IDS.humanWriter,
      body: text,
      createdAt: new Date().toISOString(),
      quote: quote
        ? { body: quote.body, writerId: quote.writerId, name: quote.name }
        : undefined,
    };
    try {
      const withMine: KuolieTrial = {
        ...openTrial,
        lines: [...(openTrial.lines ?? []), line],
      };
      await db.atomic("kuolie", [{ store: "kuolie_trials", put: withMine }], undefined,
        { store: "kuolie_trials", id: openTrial.id, value: openTrial });
      setDraft("");
      setQuote(null);
      trials.reload();
    } catch (err) {
      noteTrial(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function triggerAiReply() {
    if (!openTrial) return;
    if (generating) return;
    if (!isTrialWritable(openTrial)) {
      noteTrial("窗已经合上，不能再请对方写了。");
      return;
    }
    setGenerating(true);
    setTrialErr(null);
    setStatusLine("正在输入…");
    try {
      await replyToTrial(openTrial, writers.rows);
      trials.reload();
    } catch (err) {
      const message =
        err instanceof LlmError && err.kind === "config"
          ? "还没有接通模型。去设置里填接口、密钥和模型，再请对方写一句。"
          : err instanceof Error
            ? err.message
            : String(err);
      noteTrial(message);
      trials.reload();
    } finally {
      setGenerating(false);
      setStatusLine(null);
    }
  }

  async function rerollLine(lineId: string) {
    if (!openTrial || busy || generating) return;
    setGenerating(true);
    setStatusLine("正在书写…");
    try {
      await rerollTrialLine(openTrial, writers.rows, lineId);
      setOpenActsId(null);
      trials.reload();
    } catch (err) {
      noteTrial(err instanceof Error ? err.message : String(err));
    } finally {
      setGenerating(false);
      setStatusLine(null);
    }
  }

  async function deleteLine(lineId: string) {
    if (!openTrial || busy || generating || !isTrialWritable(openTrial)) return;
    const next: KuolieTrial = {
      ...openTrial,
      lines: (openTrial.lines ?? []).filter((row) => row.id !== lineId),
    };
    const otherId = openTrial.writerA === SEED_IDS.humanWriter ? openTrial.writerB : openTrial.writerA;
    try { await changeTrialHistory(openTrial.id, otherId, next, openTrial); }
    catch (error) { setTrialErr(error instanceof Error ? error.message : "删除失败"); return; }
    trials.reload();
  }

  function quoteLine(line: TrialLine) {
    setQuote({
      body: line.body.trim(),
      writerId: line.writerId,
      name: nameOf(line.writerId),
    });
  }

  function noteTrial(message: string) {
    setTrialErr(message);
  }

  function trialLede(trial: KuolieTrial) {
    if (trial.status === "converted") {
      return "河已经并进同一条。岸上仍是两个人。";
    }
    if (isTrialWritable(trial)) {
      return `这扇窗口开到${dayLabel(trial.endsAt)}，请多了解对方再做决定吧。这里不写戏，只了解对方`;
    }
    return "窗已经合上。字还在，话停在这里。";
  }

  useEffect(() => {
    if (modal || busy) return;
    const due = trials.rows.find(
      (row) => isTrialDue(row) && !promptedTrialIds.includes(row.id),
    );
    if (!due) return;
    void markTrialPrompted(due.id);
    confirmFriends(due, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trials.rows, promptedTrialIds, modal, busy, clock]);

  const problem = posts.error || applications.error || trials.error || writers.error;
  const liveStatus = (status: TrialStatus) =>
    status === "pending" || status === "active" || status === "converted";
  const outgoing = applications.rows.filter(
    (row) =>
      row.fromWriterId === SEED_IDS.humanWriter &&
      (liveStatus(row.status) || row.status === "declined"),
  );
  const incoming = applications.rows.filter(
    (row) =>
      row.toWriterId === SEED_IDS.humanWriter &&
      (liveStatus(row.status) || row.status === "declined"),
  );

  async function removeTie(row: KuolieApplication) {
    if (row.status === "converted") return;
    setBusy(true);
    try {
      const trial = trials.rows.find((item) => item.applicationId === row.id);
      if (trial && trial.status !== "converted") await kuolieData.deleteTrial(trial.id);
      await kuolieData.deleteApplication(row.id);
      applications.reload();
      trials.reload();
      ping("已从往来拿掉");
    } catch (err) {
      ping(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppPane appId="kuolie">
      <Link className="kl-home" to="/" aria-label="回河面">
        回河面
      </Link>
      <div className="kl-tools">
        {ties ? null : (
          <>
            <button
              type="button"
              className="kl-tool"
              aria-label="发一条自介"
              onClick={() => setComposeOpen(true)}
            >
              <KlIcon name="plus" />
            </button>
            <button
              type="button"
              className="kl-tool"
              aria-label="刷新"
              disabled={busy}
              onClick={() => void refreshFeed()}
            >
              <KlIcon name="refresh" busy={busy} />
            </button>
          </>
        )}
        <button
          type="button"
          className="kl-tool"
          aria-label={ties ? "自介" : "往来"}
          onClick={() => setParams(ties ? {} : { pane: "ties" }, { replace: true })}
        >
          <KlIcon name={ties ? "grid" : "inbox"} />
        </button>
      </div>
      {problem ? <p className="warn kl-pad">{problem}</p> : null}
      {feedError ? (
        <p className="warn paper-err kl-banner kl-pad" role="alert">
          <span>{feedError}</span>
          <button
            type="button"
            className="kl-banner-x"
            aria-label="关掉这条提示"
            onClick={() => setFeedError(null)}
          >
            <X size={13} strokeWidth={2} />
          </button>
        </p>
      ) : null}
      {statusLine && !openTrial ? <p className="kl-status-line">{statusLine}</p> : null}
      {!ties ? <TickerSection /> : null}
      {ties ? (
        <div className="cols kl-pad">
          <TieColumn
            title="我投出的"
            empty="还没有投出。去自介里点一张卡。"
            rows={outgoing}
            nameOf={(row) => nameOf(row.toWriterId)}
            writerIdOf={(row) => row.toWriterId}
            plazaSrc={plazaSrc}
            plazaNick={plazaNick}
            trials={trials.rows}
            busy={busy}
            onOpenTrial={setOpenTrialId}
            onConvert={confirmFriends}
            onDelete={(row) => void removeTie(row)}
            canDelete={(status) => status === "declined"}
          />
          <TieColumn
            title="别人投来的"
            empty="还没有人投来。"
            rows={incoming}
            nameOf={(row) => nameOf(row.fromWriterId)}
            writerIdOf={(row) => row.fromWriterId}
            plazaSrc={plazaSrc}
            plazaNick={plazaNick}
            trials={trials.rows}
            busy={busy}
            onOpenTrial={setOpenTrialId}
            onConvert={confirmFriends}
            onAccept={(row) => void accept(row)}
            onDecline={(row) => void decline(row)}
            onDelete={(row) => void removeTie(row)}
            canDelete={(status) => status !== "converted"}
          />
        </div>
      ) : (
        <div className="kl-feed">
          {ordered.length === 0 ? (
            <p className="empty kl-empty">还没有自介。点右上角加号写一条，或点刷新让河面来人。</p>
          ) : (
            ordered.map((post, index) => (
              <IntroCard
                key={post.id}
                post={post}
                writer={writerOf(post.writerId)}
                plazaSrc={plazaSrc}
                plazaNick={plazaNick}
                index={index}
                selected={selected === post.id}
                onToggle={() => setSelected((cur) => (cur === post.id ? null : post.id))}
                onApply={() => openApply(post)}
                onView={() => openProfile(post)}
              />
            ))
          )}
        </div>
      )}
      {ties ? (
        <p className="empty kl-pad">
          {friends.rows.length > 0
            ? `好友 ${friends.rows.length} 对。好友不等于戏里的关系。`
            : "还没有成为好友。试聊三天，双方愿意才算。"}
        </p>
      ) : null}
      <Sheet open={Boolean(openTrial)} variant="trial">
        {openTrial ? (
          <>
            <header className="trial-head" data-trial-remain={remainMinutes(openTrial.endsAt)}>
              <div className="trial-head-main">
                <button
                  type="button"
                  className="trial-back"
                  aria-label="关闭"
                  onClick={() => setOpenTrialId(null)}
                >
                  <ChevronLeft size={18} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  className="trial-av"
                  aria-label={`看${nameOf(otherWriter(openTrial))}主页`}
                  onClick={() => openWriterCard(otherWriter(openTrial))}
                >
                  <KlFace
                    writerId={otherWriter(openTrial)}
                    size={40}
                    delay={0}
                    plazaSrc={plazaSrc}
                    plazaNick={plazaNick}
                  />
                </button>
                <button
                  type="button"
                  className="trial-head-copy"
                  onClick={() => openWriterCard(otherWriter(openTrial))}
                >
                  <h2>{nameOf(otherWriter(openTrial))}</h2>
                  <p>{trialLede(openTrial)}</p>
                </button>
              </div>
              <div className="trial-head-actions">
                {openTrial.status === "active" ? (
                  <button
                    type="button"
                    className="pill"
                    disabled={busy}
                    onClick={() => confirmFriends(openTrial, isTrialDue(openTrial))}
                  >
                    成为好友
                  </button>
                ) : null}
              </div>
            </header>
            <div className="trial-msgs">
              {(openTrial.lines ?? []).length === 0 ? (
                <p className="empty">试聊已打开。先写一句。</p>
              ) : (
                (openTrial.lines ?? []).map((line) => {
                  const mine = line.writerId === SEED_IDS.humanWriter;
                  return (
                    <div key={line.id} className={`${mine ? "m me" : "m"}${openActsId === line.id ? " is-open" : ""}`}>
                      <div
                        className="bubble"
                        onClick={() => {
                          if (!trialOpen) return;
                          setOpenActsId((cur) => (cur === line.id ? null : line.id));
                        }}
                      >
                        {line.quote ? (
                          <div className="trial-quote">
                            <span>{line.quote.name || nameOf(line.quote.writerId)}</span>
                            {clipQuote(line.quote.body)}
                          </div>
                        ) : null}
                        {line.body}
                      </div>
                      {trialOpen ? (
                        <div className="trial-msg-acts">
                          <button
                            type="button"
                            className="trial-ico"
                            aria-label="引用"
                            onClick={() => quoteLine(line)}
                          >
                            <Quote size={14} strokeWidth={1.8} />
                          </button>
                          {!mine ? (
                            <button
                              type="button"
                              className="trial-ico"
                              aria-label="重来"
                              disabled={generating}
                              onClick={() => void rerollLine(line.id)}
                            >
                              <RotateCcw size={14} strokeWidth={1.8} />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="trial-ico"
                            aria-label="删除"
                            disabled={busy || generating}
                            onClick={() => void deleteLine(line.id)}
                          >
                            <Trash2 size={14} strokeWidth={1.8} />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
              {generating ? (
                <div className="m" aria-live="polite">
                  <div className="bubble trial-typing">
                    <span className="typing">
                      <span />
                      <span />
                      <span />
                    </span>
                  </div>
                </div>
              ) : null}
            </div>
            {trialOpen ? (
              <div className="trial-foot">
                {quote ? (
                  <div className="trial-quote-chip">
                    <div>
                      <b>{quote.name}</b>
                      <p>{clipQuote(quote.body)}</p>
                    </div>
                    <button type="button" className="trial-ico" aria-label="取消引用" onClick={() => setQuote(null)}>
                      <X size={14} strokeWidth={2} />
                    </button>
                  </div>
                ) : null}
                {trialErr ? (
                  <p className="trial-toast" role="alert">
                    {trialErr}{" "}
                    {trialErr.includes("设置") ? (
                      <Link to="/settings">打开设置</Link>
                    ) : null}
                  </p>
                ) : null}
                <form
                  className="trial-compose"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void persistUserLine();
                  }}
                >
                  <input
                    value={draft}
                    maxLength={500}
                    placeholder={generating ? "对方正在写…" : quote ? "接这句话…" : "点击输入…"}
                    aria-label="试聊"
                    onChange={(event) => setDraft(event.target.value)}
                  />
                  <button
                    type="submit"
                    className="trial-ico pri"
                    aria-label="只发送这句话"
                    disabled={busy || generating || !draft.trim()}
                  >
                    <Send size={16} strokeWidth={1.9} />
                  </button>
                  <button
                    type="button"
                    className="trial-ico pri"
                    aria-label="请对方回复"
                    disabled={generating}
                    onClick={() => void triggerAiReply()}
                  >
                    <Sparkles size={16} strokeWidth={1.9} />
                  </button>
                </form>
              </div>
            ) : (
              <p className="empty trial-closed">窗已经合上。</p>
            )}
          </>
        ) : null}
      </Sheet>
      {modal ? <Modal spec={modal} busy={busy} onClose={() => setModal(null)} /> : null}
      {cardWriterId ? (
        <NameCard
          post={ordered.find((row) => row.writerId === cardWriterId)}
          writer={writerOf(cardWriterId)}
          plazaSrc={plazaSrc}
          nick={plazaNick}
          onClose={() => setCardWriterId(null)}
        />
      ) : null}
      {composeOpen ? (
        <ComposeIntro
          writer={writerOf(SEED_IDS.humanWriter)}
          onClose={() => setComposeOpen(false)}
          onSave={async (draftPost) => {
            await kuolieData.putPost(draftPost);
            await capKuolieFeed();
            posts.reload();
            writers.reload();
            setComposeOpen(false);
            ping("已写进扩列");
          }}
        />
      ) : null}
      <PaperToast text={toast} />
    </AppPane>
  );
}

function otherWriter(trial: KuolieTrial) {
  return trial.writerA === SEED_IDS.humanWriter ? trial.writerB : trial.writerA;
}

function present(post: KuoliePost, writer?: Writer) {
  const cn = post.cn || writer?.cn || "写作者";
  const blurb = post.blurb || (post.body.includes("【") ? writer?.bio || post.body : post.body);
  const tags = post.tags?.length
    ? post.tags
    : writer?.boundaries?.length
      ? writer.boundaries
      : [post.want];
  const face = resolveFace(post.face);
  return { cn, blurb, tags, face, want: post.want };
}

function IntroCard({
  post,
  writer,
  plazaSrc,
  plazaNick,
  index,
  selected,
  onToggle,
  onApply,
  onView,
}: {
  post: KuoliePost;
  writer?: Writer;
  plazaSrc?: string;
  plazaNick?: string;
  index: number;
  selected: boolean;
  onToggle: () => void;
  onApply: () => void;
  onView: () => void;
}) {
  const card = present(post, writer);
  const mine = post.writerId === SEED_IDS.humanWriter;
  const actions =
    mine || !selected ? null : (
      <div className="kl-act">
        <button
          type="button"
          className="kl-btn kl-btn-ghost"
          onClick={(event) => {
            event.stopPropagation();
            onView();
          }}
        >
          看主页
        </button>
        <button
          type="button"
          className="kl-btn kl-btn-pri"
          onClick={(event) => {
            event.stopPropagation();
            onApply();
          }}
        >
          投递申请
        </button>
      </div>
    );
  const style = {
    animationDelay: `${index * 70}ms`,
  } as CSSProperties;

  function onKey(event: KeyboardEvent<HTMLElement>) {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onToggle();
    }
  }

  return (
    <article
      className={`card kl-card ${card.face.className}${!mine && selected ? " sel" : ""}${mine ? " mine" : ""}`}
      data-motion={MOTIONS[index % MOTIONS.length]}
      style={style}
      tabIndex={mine ? -1 : 0}
      aria-expanded={mine ? undefined : selected}
      onClick={mine ? undefined : onToggle}
      onKeyDown={mine ? undefined : onKey}
    >
      {mine ? <span className="kl-me">我</span> : null}
      <FaceBody
        layout={card.face.layout}
        card={card}
        writerId={post.writerId}
        plazaSrc={plazaSrc}
        plazaNick={plazaNick}
        index={index}
        actions={actions}
      />
    </article>
  );
}

function KlFace({
  writerId,
  size,
  delay,
  plazaSrc,
  plazaNick,
}: {
  writerId: string;
  size: number;
  delay: number;
  plazaSrc?: string;
  plazaNick?: string;
}) {
  const mine = writerId === SEED_IDS.humanWriter;
  return (
    <Face
      writerId={writerId}
      src={mine ? plazaSrc : undefined}
      name={mine ? plazaNick : undefined}
      size={size}
      delay={delay}
    />
  );
}

function FaceBody({
  layout,
  card,
  writerId,
  plazaSrc,
  plazaNick,
  index,
  actions,
}: {
  layout: FaceLayout;
  card: { cn: string; blurb: string; tags: string[]; want: string };
  writerId: string;
  plazaSrc?: string;
  plazaNick?: string;
  index: number;
  actions: ReactNode;
}) {
  if (layout === "planet") {
    return (
      <>
        <div className="bw">
          <KlFace writerId={writerId} size={72} delay={index * 180} plazaSrc={plazaSrc} plazaNick={plazaNick} />
          {card.tags.slice(0, 3).map((tag, tagIndex) => (
            <span key={tag} className={`oc o${tagIndex}`} style={{ transitionDelay: `${tagIndex * 70}ms` }}>
              {tag}
            </span>
          ))}
        </div>
        <h3>{card.cn}</h3>
        <p className="bio">{card.blurb}</p>
        {actions}
      </>
    );
  }

  if (layout === "letter") {
    return (
      <>
        <div className="lt">{card.blurb}</div>
        <div className="gl env">
          <span className="kl-face-mark sm">
            <KlFace writerId={writerId} size={36} delay={index * 180} plazaSrc={plazaSrc} plazaNick={plazaNick} />
          </span>
          <h3>{card.cn}</h3>
          <p className="bio">{card.tags.join(" · ")}</p>
        </div>
        {actions}
      </>
    );
  }

  if (layout === "bubble") {
    return (
      <>
        <div className="bub">
          <span className="line">{card.blurb}</span>
          {actions}
        </div>
        <div className="who">
          <span className="kl-face-mark">
            <KlFace writerId={writerId} size={40} delay={index * 180} plazaSrc={plazaSrc} plazaNick={plazaNick} />
          </span>
          <div>
            <h3>{card.cn}</h3>
            <p className="bio">{card.tags.join(" · ")}</p>
          </div>
        </div>
      </>
    );
  }

  if (layout === "ticket") {
    return (
      <>
        <div className="tp">
          <span className="kl-face-mark sm">
            <KlFace writerId={writerId} size={36} delay={index * 180} plazaSrc={plazaSrc} plazaNick={plazaNick} />
          </span>
          <h3>{card.cn}</h3>
          <p className="bio">{card.blurb}</p>
        </div>
        <div className="sb">
          {card.tags.map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
        {actions}
      </>
    );
  }

  if (layout === "quote") {
    return (
      <>
        <span className="kl-face-mark sm">
          <KlFace writerId={writerId} size={36} delay={index * 180} plazaSrc={plazaSrc} plazaNick={plazaNick} />
        </span>
        <p className="bio">
          <QuoteText text={card.blurb} />
        </p>
        <h3>{card.cn}</h3>
        {actions}
      </>
    );
  }

  if (layout === "os") {
    return (
      <>
        <div className="os-bar">
          <span className="os-lights" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="os-path">{card.tags[0] ?? "扩列"}</span>
        </div>
        <div className="os-body">
          <span className="kl-face-mark">
            <KlFace writerId={writerId} size={48} delay={index * 180} plazaSrc={plazaSrc} plazaNick={plazaNick} />
          </span>
          <div>
            <h3>{card.cn}</h3>
            <p className="bio">{card.blurb}</p>
            {card.want ? <span className="kl-want">{card.want}</span> : null}
          </div>
        </div>
        {actions}
      </>
    );
  }

  if (layout === "strip") {
    return (
      <>
        <div className="kl-bracket" aria-hidden="true">
          <span>t(</span>
          <span className="kl-bracket-word">{card.cn.slice(0, 1) || "ae"}</span>
          <span>)do</span>
        </div>
        <div className="strip-grid">
          <div className="photo-strip" aria-hidden="true">
            <span className="strip-cell kl-strip-mark">
              <KlFace writerId={writerId} size={44} delay={index * 180} plazaSrc={plazaSrc} plazaNick={plazaNick} />
            </span>
            {card.tags.slice(0, 2).map((tag) => (
              <span key={tag} className="strip-cell">
                {tag.slice(0, 1)}
              </span>
            ))}
          </div>
          <div>
            <h3>{card.cn}</h3>
            {card.want ? <span className="kl-loc">{card.want}</span> : null}
            <p className="bio">{card.blurb}</p>
            <div className="tags">
              {card.tags.map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
            </div>
          </div>
        </div>
        {actions}
      </>
    );
  }

  if (layout === "box") {
    return (
      <>
        <div className="bound">
          <i className="anchor tl" />
          <i className="anchor tr" />
          <i className="anchor bl" />
          <i className="anchor br" />
          <div className="glass-3d-row">
            <span className="kl-face-mark">
              <KlFace writerId={writerId} size={48} delay={index * 180} plazaSrc={plazaSrc} plazaNick={plazaNick} />
            </span>
            <div>
              {card.tags[0] ? <span className="kl-kicker">{card.tags[0]}</span> : null}
              <h3>{card.cn}</h3>
              <p className="bio">{card.blurb}</p>
            </div>
          </div>
          <div className="barcode" aria-hidden="true" />
        </div>
        {actions}
      </>
    );
  }

  if (layout === "editorial") {
    const lines = [card.blurb, ...card.tags].slice(0, 3);
    return (
      <>
        <div className="kl-edit-head">
          <span className="kl-face-mark sm">
            <KlFace writerId={writerId} size={32} delay={index * 180} plazaSrc={plazaSrc} plazaNick={plazaNick} />
          </span>
          <h3 className="edit-name">{card.cn}</h3>
          <span className="kl-edit-no">{String(index + 1).padStart(2, "0")}</span>
        </div>
        <div className="deck">
          {lines.map((line, i) => (
            <p key={`${line}-${i}`} className={i === 1 || (i === 0 && lines.length === 1) ? "deck-line on" : "deck-line"}>
              {line}
            </p>
          ))}
        </div>
        {actions}
      </>
    );
  }

  return (
    <>
      <span className="kl-face-mark">
        <KlFace writerId={writerId} size={48} delay={index * 180} plazaSrc={plazaSrc} plazaNick={plazaNick} />
      </span>
      <div className="copy">
        <h3>{card.cn}</h3>
        <p className="bio">{card.blurb}</p>
      </div>
      {actions}
    </>
  );
}

function ComposeIntro({
  writer,
  onClose,
  onSave,
}: {
  writer?: Writer;
  onClose: () => void;
  onSave: (post: KuoliePost) => void | Promise<void>;
}) {
  const [blurb, setBlurb] = useState("");
  const [want, setWant] = useState("");
  const [tags, setTags] = useState("");
  const [face, setFace] = useState("chip");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function confirm() {
    if (!blurb.trim() || !want.trim()) {
      setError("想说的和想扩都要写。");
      return;
    }
    if (saving) return;
    const tagList = tags
      .split(/[,，、\s]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    const post: KuoliePost = {
      id: createId<PostId>("pst"),
      writerId: SEED_IDS.humanWriter,
      body: blurb.trim(),
      want: want.trim(),
      createdAt: new Date().toISOString(),
      blurb: blurb.trim(),
      cn: writer?.cn,
      tags: tagList,
      face,
    };
    setError(null);
    setSaving(true);
    try {
      await onSave(post);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <FramePortal>
    <div
      className="scrim kl-sheet-scrim"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div className="dlg kl-sheet" role="dialog" aria-modal="true" aria-labelledby="compose-title">
        <div className="dlg-body">
          <h3 id="compose-title">写一条自介</h3>
          <p>会记在本机扩列仓里。先不经过模型。</p>
          <div className="dlg-fields">
            <label>
              想说的
              <textarea
                placeholder="一小段自介"
                value={blurb}
                onChange={(event) => setBlurb(event.target.value)}
              />
            </label>
            <label>
              想扩
              <input
                placeholder="想找什么样的搭档"
                value={want}
                onChange={(event) => setWant(event.target.value)}
              />
            </label>
            <label>
              标签（可选）
              <input
                placeholder="用逗号或空格分开"
                value={tags}
                onChange={(event) => setTags(event.target.value)}
              />
            </label>
            <label>
              卡片样子
              <span className="face-picks">
                {FACE_IDS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className={face === id ? "pill on" : "pill"}
                    aria-pressed={face === id}
                    onClick={() => setFace(id)}
                  >
                    {FACE_REGISTRY[id]?.label ?? id}
                  </button>
                ))}
              </span>
            </label>
          </div>
          {error ? <p className="dlg-error">{error}</p> : null}
        </div>
        <div className="r">
          <button type="button" className="kl-btn kl-btn-ghost" disabled={saving} onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="kl-btn kl-btn-pri"
            disabled={saving || !blurb.trim() || !want.trim()}
            onClick={() => void confirm()}
          >
            {saving ? "请稍等…" : "发出"}
          </button>
        </div>
      </div>
    </div>
    </FramePortal>
  );
}

function QuoteText({ text }: { text: string }) {
  const key = "他们下一句会怎么说";
  const at = text.indexOf(key);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark>{key}</mark>
      {text.slice(at + key.length)}
    </>
  );
}

function TieColumn({
  title,
  empty,
  rows,
  nameOf,
  writerIdOf,
  plazaSrc,
  plazaNick,
  trials,
  busy,
  onOpenTrial,
  onConvert,
  onAccept,
  onDecline,
  onDelete,
  canDelete,
}: {
  title: string;
  empty: string;
  rows: KuolieApplication[];
  nameOf: (row: KuolieApplication) => string;
  writerIdOf: (row: KuolieApplication) => string;
  plazaSrc?: string;
  plazaNick?: string;
  trials: KuolieTrial[];
  busy: boolean;
  onOpenTrial: (id: string) => void;
  onConvert: (trial: KuolieTrial) => void;
  onAccept?: (row: KuolieApplication) => void;
  onDecline?: (row: KuolieApplication) => void;
  onDelete?: (row: KuolieApplication) => void;
  canDelete?: (status: TrialStatus) => boolean;
}) {
  return (
    <div className="tie-col">
      <h3>{title}</h3>
      {rows.length === 0 ? <p className="empty">{empty}</p> : null}
      {GROUPS.map((status) => {
        const group = rows.filter((row) => row.status === status);
        if (group.length === 0) return null;
        return (
          <div key={status}>
            <div className="lab">{GROUP_LABEL[status]}</div>
            {group.map((row) => {
              const trial = trials.find((item) => item.applicationId === row.id);
              const writable = trial ? isTrialWritable(trial) : false;
              const canFriend = Boolean(trial && trial.status === "active");
              return (
                <article key={row.id} className="tie-card">
                  <span className={`kl-status kl-status-${status}`}>
                    <i aria-hidden="true" />
                    {GROUP_LABEL[status]}
                  </span>
                  <b>
                    <span className="kl-face-mark sm">
                      <KlFace
                        writerId={writerIdOf(row)}
                        size={28}
                        delay={0}
                        plazaSrc={plazaSrc}
                        plazaNick={plazaNick}
                      />
                    </span>
                    {nameOf(row)}
                  </b>
                  <p className="bio">{row.reason}</p>
                  {trial && writable ? <p className="bio">试聊至 {dayLabel(trial.endsAt)}</p> : null}
                  {trial?.status === "expired" ? <p className="bio">试聊已关窗</p> : null}
                  <div className="r">
                    {status === "pending" && onAccept && onDecline ? (
                      <>
                        <button type="button" className="pill pri" disabled={busy} onClick={() => onAccept(row)}>
                          接受试聊
                        </button>
                        <button type="button" className="pill" disabled={busy} onClick={() => onDecline(row)}>
                          婉拒
                        </button>
                      </>
                    ) : null}
                    {trial ? (
                      <button type="button" className="pill pri" onClick={() => onOpenTrial(trial.id)}>
                        {writable ? "进入试聊" : "看旧内容"}
                      </button>
                    ) : null}
                    {trial && canFriend ? (
                      <button type="button" className="pill" disabled={busy} onClick={() => onConvert(trial)}>
                        成为好友
                      </button>
                    ) : null}
                    {onDelete && canDelete?.(status) ? (
                      <button type="button" className="pill" disabled={busy} onClick={() => onDelete(row)}>
                        删除
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function TickerSection() {
  const loop = `${KL_MARQUEE}${KL_MARQUEE}`;
  return (
    <section className="kl-ticker" aria-label="往来摘要">
      <div className="kl-vbox is-board is-static">
        <div className="kl-vtrack">
          <div className="kl-vitem">
            <span>暂未有新消息</span>
          </div>
        </div>
      </div>
      <div className="kl-marquee" aria-hidden="true">
        <div className="kl-marquee-track">
          <span>{loop}</span>
          <span>{loop}</span>
        </div>
      </div>
    </section>
  );
}

function clipQuote(text: string) {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= 72) return t;
  return `${t.slice(0, 72)}…`;
}

function dayLabel(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function remainMinutes(iso: string) {
  const ms = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(ms)) return "";
  return String(Math.max(0, Math.round(ms / 60000)));
}

export default KuoliePage;
