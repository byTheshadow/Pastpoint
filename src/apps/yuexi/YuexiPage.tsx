import { useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { AppPane } from "@apps/_shared/AppPane";
import { useStoreList } from "@apps/_shared/useStore";
import { xifangData } from "@apps/xifang/data";
import { kernel } from "@kernel/context";
import { createId } from "@kernel/ids";
import type { ApplicationId } from "@kernel/ids";
import type { Skin, YuexiApplication, YuexiPost } from "@kernel/models";
import { SEED_IDS } from "@kernel/seed";
import { CardActions } from "../../ui/CardActions";
import { FramePortal } from "../../ui/FramePortal";
import { Modal, type ModalSpec } from "../../ui/Modal";
import { PaperHeader } from "../../ui/PaperHeader";
import { yuexiData } from "./data";
import { generateYuexiBatch } from "./generate";

export function YuexiPage() {
  const navigate = useNavigate();
  const posts = useStoreList<YuexiPost>("yuexi_posts");
  const apps = useStoreList<YuexiApplication>("yuexi_applications");
  const skins = useStoreList<Skin>("kernel_skins");
  const [selected, setSelected] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notebook, setNotebook] = useState<YuexiPost | null>(null);

  const ordered = [...posts.rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  async function apply(post: YuexiPost, reasonText: string) {
    setBusy(true);
    setError(null);
    try {
      const existing = apps.rows.find(
        (row) => row.postId === post.id && row.fromWriterId === SEED_IDS.humanWriter,
      );
      if (existing?.status === "trying" || existing?.status === "formal") {
        const rooms = await xifangData.listRooms();
        const room = rooms.find((row) => row.fromPostId === post.id);
        if (room) {
          navigate(`/xifang/${room.id}`);
          return;
        }
      }
      const application: YuexiApplication = {
        id: existing?.id ?? createId<ApplicationId>("yap"),
        postId: post.id,
        fromWriterId: SEED_IDS.humanWriter,
        fromSkinId: SEED_IDS.humanSkin,
        reason: reasonText.trim(),
        status: "trying",
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      };
      await yuexiData.putApplication(application);
      await yuexiData.putPost({ ...post, filled: true });
      kernel.bus.publish({
        type: "yuexi.application.accepted",
        source: "yuexi",
        payload: {
          applicationId: application.id,
          postId: post.id,
          userSkinId: SEED_IDS.humanSkin,
          partnerSkinId: post.skinId,
          relation: post.relationWanted,
        },
      });
      apps.reload();
      posts.reload();
      await waitForRoom(post.id);
      const rooms = await xifangData.listRooms();
      const room = rooms.find((row) => row.fromPostId === post.id);
      if (!room) throw new Error("试戏房还没打开。再试一次。");
      navigate(`/xifang/${room.id}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      throw new Error(message);
    } finally {
      setBusy(false);
    }
  }

  function onReply(post: YuexiPost) {
    const existing = apps.rows.find(
      (row) => row.postId === post.id && row.fromWriterId === SEED_IDS.humanWriter,
    );
    if (existing?.status === "trying" || existing?.status === "formal") {
      void apply(post, existing.reason).catch(() => undefined);
      return;
    }
    const skin = skins.rows.find((row) => row.id === post.skinId);
    setModal({
      icon: "play",
      title: "应戏",
      summary: `${post.title} · ${skin?.name ?? "皮"}。留一句话，不会自动成为好友。`,
      placeholder: "你想怎么接这一出戏…",
      confirmLabel: "递出",
      cancelLabel: "取消",
      onConfirm: (reason) => apply(post, reason),
    });
  }

  function onSkin(post: YuexiPost) {
    setNotebook(post);
  }

  return (
    <AppPane appId="yuexi">
      <PaperHeader
        title="约戏"
        rotate={20}
        lede="一张帖子就是一出戏的开头。应戏只是递出一句话，不会自动成为好友。守灯人接下之后，试戏开在对戏里。看人设只看见镜中我。"
        tool={
          <button
            type="button"
            className="paper-entry"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setError(null);
              void generateYuexiBatch()
                .then(() => posts.reload())
                .catch((err) => setError(err instanceof Error ? err.message : String(err)))
                .finally(() => setBusy(false));
            }}
          >
            {busy ? "生成中" : "更新"}
          </button>
        }
      />
      {error ? <p className="warn">{error}</p> : null}
      <div className="tape-archive">
        {ordered.map((post, index) => {
          const skin = skins.rows.find((row) => row.id === post.skinId);
          const joined = apps.rows.some(
            (row) =>
              row.postId === post.id &&
              row.fromWriterId === SEED_IDS.humanWriter &&
              (row.status === "trying" || row.status === "formal"),
          );
          const tint = index % 2 === 0 ? "cyan" : "lime";
          return (
            <article
              key={post.id}
              className={`tape${selected === post.id ? " sel" : ""} tape-${tint}`}
              style={{ animationDelay: `${index * 90}ms` } as CSSProperties}
              tabIndex={0}
              onClick={() => setSelected((cur) => (cur === post.id ? null : post.id))}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setSelected((cur) => (cur === post.id ? null : post.id));
                }
              }}
            >
              <div className="tape-shell">
                <span className="screw tl" aria-hidden="true" />
                <span className="screw tr" aria-hidden="true" />
                <span className="screw bl" aria-hidden="true" />
                <span className="screw br" aria-hidden="true" />
                <span className="tape-sheen" aria-hidden="true" />
                <div className="tape-label">
                  <div className="tape-top">
                    <span className="tape-meta">
                      {skin?.name ?? "皮"} · {post.style}
                      {post.filled || joined ? " · 已有人应" : ""}
                    </span>
                    <h3>{post.title}</h3>
                  </div>
                  <div className="tape-mid">
                    <span className="reel" aria-hidden="true" />
                    <p className="rel">{post.relationWanted}</p>
                    <span className="reel" aria-hidden="true" />
                  </div>
                  <p className="bio">{post.premise}</p>
                </div>
              </div>
              <CardActions
                primary={{ label: joined ? "进入这一场" : "应戏", onClick: () => onReply(post) }}
                secondary={{ label: "看人设", onClick: () => onSkin(post) }}
              />
            </article>
          );
        })}
      </div>
      {apps.rows.length > 0 ? (
        <div className="quiet-actions">
          {apps.rows.map((row) => (
            <span key={row.id} className="pill">
              {row.status === "trying" ? "试戏中" : row.status === "formal" ? "正式场" : row.status} · {row.reason}
            </span>
          ))}
        </div>
      ) : null}
      {modal ? <Modal spec={modal} busy={busy} onClose={() => setModal(null)} /> : null}
      {notebook ? (
        <SkinNotebook
          post={notebook}
          skin={skins.rows.find((row) => row.id === notebook.skinId)}
          onClose={() => setNotebook(null)}
        />
      ) : null}
    </AppPane>
  );
}

function SkinNotebook({
  post,
  skin,
  onClose,
}: {
  post: YuexiPost;
  skin?: Skin;
  onClose: () => void;
}) {
  return (
    <FramePortal>
      <div
        className="scrim"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <article className="notebook" role="dialog" aria-modal="true" aria-labelledby="nb-title">
          <div className="notebook-body">
            <p className="notebook-kicker">人设笔记</p>
            <h3 id="nb-title">{skin?.name ?? "未署名的皮"}</h3>
            <p className="notebook-line">
              <span>镜中我</span>
              {skin?.mirror ?? skin?.summary ?? post.premise}
            </p>
            <p className="notebook-line">
              <span>口吻</span>
              {skin?.voice ?? "—"}
            </p>
            <p className="notebook-line">
              <span>想要的关系</span>
              {post.relationWanted}
            </p>
            <p className="notebook-line">
              <span>场次</span>
              {post.title}
            </p>
            <p className="notebook-line">
              <span>前提</span>
              {post.premise}
            </p>
          </div>
          <div className="r">
            <button type="button" className="pill" onClick={onClose}>
              合上
            </button>
          </div>
        </article>
      </div>
    </FramePortal>
  );
}

function waitForRoom(postId: string) {
  return new Promise<void>((resolve) => {
    const started = Date.now();
    const tick = async () => {
      const rooms = await xifangData.listRooms();
      if (rooms.some((row) => row.fromPostId === postId) || Date.now() - started > 2000) {
        resolve();
        return;
      }
      window.setTimeout(() => void tick(), 50);
    };
    void tick();
  });
}

export default YuexiPage;
