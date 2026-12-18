import {
  useEffect,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useSearchParams } from "react-router-dom";
import { AppPane } from "@apps/_shared/AppPane";
import { useStoreList } from "@apps/_shared/useStore";
import { createId } from "@kernel/ids";
import type { ApplicationId, PostId } from "@kernel/ids";
import type {
  Friendship,
  KuolieApplication,
  KuoliePost,
  KuolieTrial,
  TrialLine,
  TrialStatus,
  Writer,
} from "@kernel/models";
import { SEED_IDS } from "@kernel/seed";
import { LlmError } from "@kernel/llm";
import { FramePortal } from "../../ui/FramePortal";
import { Modal, PaperToast, type ModalSpec } from "../../ui/Modal";
import { Planet } from "../../ui/Planet";
import { Sheet } from "../../ui/Sheet";
import { kuolieData } from "./data";
import { FACE_IDS, FACE_REGISTRY, resolveFace, type FaceLayout } from "./faces";
import { capKuolieFeed, generateKuolieBatch, replyToTrial, rerollTrialReply } from "./generate";
import {
  acceptApplication,
  autoAcceptIfSimulated,
  convertToFriend,
  expireDueTrials,
  isTrialWritable,
} from "./flow";
import { KlIcon } from "./KuolieIcons";

const MOTIONS = ["tilt-up", "slide-left", "zoom-3d", "stack-unfold"] as const;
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
  const [params, setParams] = useSearchParams();
  const ties = params.get("pane") === "ties";
  const [selected, setSelected] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [openTrialId, setOpenTrialId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [composeOpen, setComposeOpen] = useState(false);
  const [cardPostId, setCardPostId] = useState<string | null>(null);
  const [feedError, setFeedError] = useState<string | null>(null);

  const ordered = [...posts.rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const writerOf = (id: string) => writers.rows.find((row) => row.id === id);
  const nameOf = (id: string) => writerOf(id)?.cn ?? "写作者";
  const openTrial = trials.rows.find((row) => row.id === openTrialId) ?? null;
  const trialOpen = openTrial ? isTrialWritable(openTrial) : false;

  useEffect(() => {
    void expireDueTrials().then((changed) => {
      if (!changed) return;
      applications.reload();
      trials.reload();
    });
    void capKuolieFeed().then(() => {
      posts.reload();
      writers.reload();
    });
    // 只在进扩列时扫一次到期，并按 50 条封顶。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 1900);
    return () => window.clearTimeout(id);
  }, [toast]);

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
    ping(accepted ? "申请已投出，对方已接受试聊" : "申请已投出，可在往来里查看");
  }

  function openApply(post: KuoliePost) {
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
    setCardPostId(post.id);
  }

  async function refreshFeed() {
    setBusy(true);
    setFeedError(null);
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
      applications.reload();
      ping("已婉拒");
    } catch (err) {
      ping(err instanceof Error ? err.message : String(err));
    }
  }

  async function becomeFriends(trial: KuolieTrial) {
    setBusy(true);
    try {
      await convertToFriend(trial);
      applications.reload();
      trials.reload();
      friends.reload();
      ping("已成为好友。好友不等于戏里的关系。");
    } catch (err) {
      ping(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function sendTrial(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!openTrial || !text || busy) return;
    if (!isTrialWritable(openTrial)) {
      ping("试聊已关窗，只能看旧内容。");
      return;
    }
    setBusy(true);
    const line: TrialLine = {
      id: createId("tln"),
      writerId: SEED_IDS.humanWriter,
      body: text,
      createdAt: new Date().toISOString(),
    };
    try {
      const withMine: KuolieTrial = {
        ...openTrial,
        lines: [...(openTrial.lines ?? []), line],
      };
      await kuolieData.putTrial(withMine);
      setDraft("");
      trials.reload();
      await replyToTrial(withMine, writers.rows);
      trials.reload();
    } catch (err) {
      ping(err instanceof Error ? err.message : String(err));
      trials.reload();
    } finally {
      setBusy(false);
    }
  }

  async function rerollChat() {
    if (!openTrial || busy) return;
    setBusy(true);
    try {
      await rerollTrialReply(openTrial, writers.rows);
      trials.reload();
    } catch (err) {
      ping(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const problem = posts.error || applications.error || trials.error || writers.error;
  const outgoing = applications.rows.filter((row) => row.fromWriterId === SEED_IDS.humanWriter);
  const incoming = applications.rows.filter((row) => row.toWriterId === SEED_IDS.humanWriter);

  return (
    <AppPane appId="kuolie">
      <header className="kl-topbar">
        <div className="kl-brand">
          扩<span>列</span>
        </div>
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
                aria-label="更新"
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
      </header>
      {problem ? <p className="warn kl-pad">{problem}</p> : null}
      {feedError ? <p className="warn paper-err kl-pad">{feedError}</p> : null}
      {!ties ? (
        <TickerSection
          applications={applications.rows}
          trials={trials.rows}
          posts={ordered}
          nameOf={nameOf}
        />
      ) : null}
      {ties ? (
        <div className="cols kl-pad">
          <TieColumn
            title="我投出的"
            empty="还没有投出。去自介里点一张卡。"
            rows={outgoing}
            nameOf={(row) => nameOf(row.toWriterId)}
            trials={trials.rows}
            busy={busy}
            onOpenTrial={setOpenTrialId}
            onConvert={(trial) => void becomeFriends(trial)}
          />
          <TieColumn
            title="别人投来的"
            empty="还没有人投来。"
            rows={incoming}
            nameOf={(row) => nameOf(row.fromWriterId)}
            trials={trials.rows}
            busy={busy}
            onOpenTrial={setOpenTrialId}
            onConvert={(trial) => void becomeFriends(trial)}
            onAccept={(row) => void accept(row)}
            onDecline={(row) => void decline(row)}
          />
        </div>
      ) : (
        <div className="kl-feed">
          {ordered.length === 0 ? (
            <p className="empty kl-empty">还没有自介。点右上角写下一条，或点刷新让河面来人。</p>
          ) : (
            ordered.map((post, index) => (
              <IntroCard
                key={post.id}
                post={post}
                writer={writerOf(post.writerId)}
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
            <header className="trial-head">
              <div>
                <h2>{nameOf(otherWriter(openTrial))}</h2>
                <p>
                  {openTrial.status === "converted"
                    ? "已经是好友。好友不等于戏里的关系。"
                    : trialOpen
                      ? `试聊至 ${dayLabel(openTrial.endsAt)}。不是好友，也不进对戏。`
                      : "试聊已关窗。旧内容还可以看。"}
                </p>
              </div>
              <div className="trial-head-actions">
                {trialOpen ? (
                  <button
                    type="button"
                    className="pill"
                    disabled={busy}
                    onClick={() => void becomeFriends(openTrial)}
                  >
                    成为好友
                  </button>
                ) : null}
                <button type="button" className="pill" onClick={() => setOpenTrialId(null)}>
                  关闭
                </button>
              </div>
            </header>
            <div className="trial-msgs">
              {(openTrial.lines ?? []).length === 0 ? (
                <p className="empty">试聊已打开。先写一句。</p>
              ) : (
                (openTrial.lines ?? []).map((line) => (
                  <div
                    key={line.id}
                    className={line.writerId === SEED_IDS.humanWriter ? "m me" : "m"}
                  >
                    <div className="bubble">{line.body}</div>
                  </div>
                ))
              )}
            </div>
            {trialOpen ? (
              <form className="trial-compose" onSubmit={(event) => void sendTrial(event)}>
                <input
                  value={draft}
                  maxLength={500}
                  placeholder={busy ? "对方正在写…" : "写一句皮下的话"}
                  aria-label="试聊"
                  onChange={(event) => setDraft(event.target.value)}
                />
                <button
                  type="button"
                  className="pill"
                  disabled={busy}
                  onClick={() => void rerollChat()}
                >
                  重来
                </button>
                <button className="pill pri" type="submit" disabled={busy || !draft.trim()}>
                  {busy ? "…" : "发送"}
                </button>
              </form>
            ) : (
              <p className="empty trial-closed">不能再发了。</p>
            )}
          </>
        ) : null}
      </Sheet>
      {modal ? <Modal spec={modal} busy={busy} onClose={() => setModal(null)} /> : null}
      {cardPostId ? (
        <NameCard
          post={ordered.find((row) => row.id === cardPostId)}
          writer={writerOf(ordered.find((row) => row.id === cardPostId)?.writerId ?? "")}
          onClose={() => setCardPostId(null)}
        />
      ) : null}
      {composeOpen ? (
        <ComposeIntro
          writer={writerOf(SEED_IDS.humanWriter)}
          busy={busy}
          onClose={() => setComposeOpen(false)}
          onSave={async (draftPost) => {
            setBusy(true);
            try {
              await kuolieData.putPost(draftPost);
              await capKuolieFeed();
              posts.reload();
              writers.reload();
              setComposeOpen(false);
              ping("已写进扩列");
            } finally {
              setBusy(false);
            }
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
  index,
  selected,
  onToggle,
  onApply,
  onView,
}: {
  post: KuoliePost;
  writer?: Writer;
  index: number;
  selected: boolean;
  onToggle: () => void;
  onApply: () => void;
  onView: () => void;
}) {
  const card = present(post, writer);
  const actions = (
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
      className={`card kl-card ${card.face.className}${selected ? " sel" : ""}`}
      data-motion={MOTIONS[index % MOTIONS.length]}
      style={style}
      tabIndex={0}
      aria-expanded={selected}
      onClick={onToggle}
      onKeyDown={onKey}
    >
      <FaceBody layout={card.face.layout} card={card} index={index} actions={actions} />
    </article>
  );
}

function FaceBody({
  layout,
  card,
  index,
  actions,
}: {
  layout: FaceLayout;
  card: { cn: string; blurb: string; tags: string[]; want: string };
  index: number;
  actions: ReactNode;
}) {
  if (layout === "planet") {
    return (
      <>
        <div className="bw">
          <Planet size={72} delay={index * 180} />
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
          <i className="av" />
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
          <span className="os-folder" aria-hidden="true" />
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
            {card.tags.slice(0, 3).map((tag) => (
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
            <span className="glass-pill" aria-hidden="true" />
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
      <i className="av" />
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
  busy,
  onClose,
  onSave,
}: {
  writer?: Writer;
  busy: boolean;
  onClose: () => void;
  onSave: (post: KuoliePost) => void | Promise<void>;
}) {
  const [blurb, setBlurb] = useState("");
  const [want, setWant] = useState("");
  const [tags, setTags] = useState("");
  const [face, setFace] = useState("chip");
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!blurb.trim() || !want.trim()) return;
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
    try {
      await onSave(post);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <FramePortal>
    <div
      className="scrim kl-sheet-scrim"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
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
          <button type="button" className="pill" disabled={busy} onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="pill pri"
            disabled={busy || !blurb.trim() || !want.trim()}
            onClick={() => void confirm()}
          >
            {busy ? "请稍等…" : "发出"}
          </button>
        </div>
      </div>
    </div>
    </FramePortal>
  );
}

function NameCard({
  post,
  writer,
  onClose,
}: {
  post?: KuoliePost;
  writer?: Writer;
  onClose: () => void;
}) {
  if (!post) return null;
  const card = present(post, writer);
  const tags = (writer?.boundaries?.length ? writer.boundaries : card.tags).slice(0, 6);
  return (
    <FramePortal>
      <div
        className="scrim kl-sheet-scrim"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <article className="kl-sheet kl-profile" role="dialog" aria-modal="true" aria-labelledby="name-card-title">
          <div className="kl-handle" aria-hidden="true" />
          <header className="kl-profile-head">
            <div>
              <p className="kl-kicker">主页</p>
              <h2 id="name-card-title">{card.cn}</h2>
            </div>
            <button type="button" className="kl-close" aria-label="收起" onClick={onClose}>
              ×
            </button>
          </header>
          <p className="kl-profile-bio">{writer?.bio ?? card.blurb}</p>
          <div className="kl-paper">
            <dl className="kl-meta">
              <div>
                <dt>文风</dt>
                <dd>{writer?.style ?? "—"}</dd>
              </div>
              <div>
                <dt>在线</dt>
                <dd>{writer?.onlineHint ?? "未写"}</dd>
              </div>
            </dl>
            <div className="kl-tags">
              {tags.map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
            </div>
          </div>
          <button type="button" className="kl-btn kl-btn-ghost kl-sheet-done" onClick={onClose}>
            收起
          </button>
        </article>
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
  trials,
  busy,
  onOpenTrial,
  onConvert,
  onAccept,
  onDecline,
}: {
  title: string;
  empty: string;
  rows: KuolieApplication[];
  nameOf: (row: KuolieApplication) => string;
  trials: KuolieTrial[];
  busy: boolean;
  onOpenTrial: (id: string) => void;
  onConvert: (trial: KuolieTrial) => void;
  onAccept?: (row: KuolieApplication) => void;
  onDecline?: (row: KuolieApplication) => void;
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
              return (
                <article key={row.id} className="tie-card">
                  <span className={`stamp stamp-${status}`} aria-hidden="true">
                    {GROUP_LABEL[status]}
                  </span>
                  <b>{nameOf(row)}</b>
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
                    {trial && writable ? (
                      <button type="button" className="pill" disabled={busy} onClick={() => onConvert(trial)}>
                        成为好友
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

function TickerSection({
  applications,
  trials,
  posts,
  nameOf,
}: {
  applications: KuolieApplication[];
  trials: KuolieTrial[];
  posts: KuoliePost[];
  nameOf: (id: string) => string;
}) {
  const items = tickerLines(applications, trials, nameOf);
  const tags = marqueeTags(posts);
  return (
    <section className="kl-ticker" aria-label="往来摘要">
      <div className={`kl-vbox${items.length < 2 ? " is-static" : ""}`}>
        <div className="kl-vtrack" style={{ "--ticker-n": Math.max(items.length, 1) } as CSSProperties}>
          {(items.length === 0
            ? [{ id: "empty", who: "还没有往来。点一张卡，投出申请。", label: "空" }]
            : items
          ).map((item) => (
            <div key={item.id} className="kl-vitem">
              <span>{item.who}</span>
              <span className="status-dot">{item.label}</span>
            </div>
          ))}
        </div>
      </div>
      {tags.length > 0 ? (
        <div className="kl-marquee">
          <div className="kl-marquee-track">
            {[...tags, ...tags].map((tag, i) => (
              <span
                key={`${tag}-${i}`}
                className={`kl-marquee-text${i % 3 === 0 ? " is-on" : ""}${i % 5 === 0 ? " is-blue" : ""}`}
              >
                {tag}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <p className="empty kl-pad">标签会跟着自介一起出现。</p>
      )}
    </section>
  );
}

function tickerLines(
  applications: KuolieApplication[],
  trials: KuolieTrial[],
  nameOf: (id: string) => string,
) {
  const fromApps = applications
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3)
    .map((row) => {
      const trial = trials.find((item) => item.applicationId === row.id);
      const label =
        row.status === "pending"
          ? "待回应"
          : row.status === "active"
            ? "试聊中"
            : row.status === "converted"
              ? "好友"
              : row.status === "declined"
                ? "已婉拒"
                : "关窗";
      const who = nameOf(row.fromWriterId === SEED_IDS.humanWriter ? row.toWriterId : row.fromWriterId);
      const mine = row.fromWriterId === SEED_IDS.humanWriter;
      return {
        id: row.id,
        who: mine ? `投给 ${who}` : `${who} 投来`,
        label: trial?.status === "expired" ? "关窗" : label,
      };
    });
  if (fromApps.length > 0) return fromApps;
  return trials
    .slice()
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, 3)
    .map((trial) => ({
      id: trial.id,
      who: nameOf(otherWriter(trial)),
      label: trial.status === "expired" ? "关窗" : trial.status === "converted" ? "好友" : "试聊",
    }));
}

function marqueeTags(posts: KuoliePost[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const post of posts) {
    for (const tag of [...(post.tags ?? []), post.want]) {
      const text = tag.trim();
      if (!text || seen.has(text)) continue;
      seen.add(text);
      out.push(text);
      if (out.length >= 12) return out;
    }
  }
  return out;
}

function dayLabel(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

export default KuoliePage;
