/**
 * 扩列看主页名片。对照 `视觉参考/名片参考3.0.html` 的 card-modal 气质与结构。
 * 看主页＝写作者名片，不是镜中我。不用果冻弹簧，不用假社交数字 / 听歌 / 瞬间 feed。
 */
import { useState } from "react";
import { Face } from "../../ui/Face";
import { FramePortal } from "../../ui/FramePortal";
import { SEED_IDS } from "@kernel/seed";
import type { KuoliePost, Writer } from "@kernel/models";

export function NameCard({
  post,
  writer,
  plazaSrc,
  nick,
  onClose,
}: {
  post?: KuoliePost;
  writer?: Writer;
  plazaSrc?: string | null;
  nick?: string;
  onClose: () => void;
}) {
  const [wantOpen, setWantOpen] = useState(false);
  if (!post && !writer) return null;
  const cn = writer?.cn || post?.cn || "写作者";
  const bio = (writer?.bio || post?.blurb || post?.body || "").trim();
  const style = writer?.style?.trim();
  const hint = writer?.onlineHint?.trim();
  const writerId = writer?.id || post?.writerId || "writer";
  const want = post?.want?.trim();
  const mine = writerId === SEED_IDS.humanWriter;
  const tags = [...(post?.tags ?? []), ...(writer?.boundaries ?? [])]
    .map((tag) => tag.trim())
    .filter((tag, i, all) => tag && all.indexOf(tag) === i)
    .slice(0, 8);
  const handle = bio.replace(/\s+/g, " ");
  return (
    <FramePortal>
      <div
        className="scrim kl-id-scrim"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <article className="kl-idcard" role="dialog" aria-modal="true" aria-labelledby="name-card-title">
          <i className="kl-orb kl-orb-a" aria-hidden="true" />
          <i className="kl-orb kl-orb-b" aria-hidden="true" />
          <i className="kl-orb kl-orb-c" aria-hidden="true" />
          <i className="kl-orb kl-orb-d" aria-hidden="true" />
          <div className="kl-id-top">
            <span className="kl-id-status">
              <i aria-hidden="true" />
              {hint || "随缘在"}
            </span>
            <button type="button" className="kl-id-close" aria-label="收起" onClick={onClose}>
              ×
            </button>
          </div>
          <div className="kl-id-scroll">
            <div className="kl-profile">
              <div className="kl-disc">
                <span className="kl-disc-ring">
                  <span className="kl-disc-inner">
                    <Face
                      writerId={writerId}
                      src={mine ? plazaSrc : undefined}
                      name={mine ? nick || cn : undefined}
                      size={64}
                      delay={80}
                    />
                  </span>
                </span>
                {want ? <span className="kl-profile-mood">{want}</span> : null}
              </div>
              <div className="kl-profile-meta">
                <div className="kl-profile-row">
                  <h2 id="name-card-title" className="kl-profile-name">
                    {cn}
                  </h2>
                  {style ? <span className="kl-id-pill">{style}</span> : null}
                </div>
                {handle ? <p className="kl-profile-handle">{handle}</p> : null}
              </div>
            </div>
            <div className="kl-id-cover">
              <i className="kl-id-cover-grid" aria-hidden="true" />
              <div className="kl-id-cover-top">
                <span>个人简介</span>
              </div>
              <p className="kl-id-cover-body">{bio || "还没有写简介。"}</p>
            </div>
            {tags.length > 0 ? (
              <div className="kl-tags">
                {tags.map((tag, index) => (
                  <span key={tag} className={index === 0 ? "kl-tags-on" : undefined}>
                    {tag}
                  </span>
                ))}
              </div>
            ) : null}
            {want ? (
              <div className={`kl-id-acc${wantOpen ? " is-open" : ""}`}>
                <button
                  type="button"
                  className="kl-id-acc-btn"
                  aria-expanded={wantOpen}
                  onClick={() => setWantOpen((open) => !open)}
                >
                  <span>想扩</span>
                  <span className="kl-id-acc-arrow" aria-hidden="true">
                    →
                  </span>
                </button>
                {wantOpen ? <p className="kl-id-acc-body">{want}</p> : null}
              </div>
            ) : null}
          </div>
          <div className="kl-id-dock">
            <button type="button" className="kl-id-fold" onClick={onClose}>
              收起
            </button>
          </div>
        </article>
      </div>
    </FramePortal>
  );
}
