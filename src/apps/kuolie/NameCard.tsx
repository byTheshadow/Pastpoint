/**
 * 扩列看主页名片。对照 `视觉参考/看主页名片2.0.html` 的玻璃社交卡气质，不用果冻弹簧。
 */
import { X } from "../../ui/icons";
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
  if (!post && !writer) return null;
  const cn = writer?.cn || post?.cn || "写作者";
  const bio = writer?.bio || post?.blurb || post?.body || "";
  const role = writer?.style;
  const hint = writer?.onlineHint;
  const writerId = writer?.id || post?.writerId || "writer";
  const want = post?.want;
  const mine = writerId === SEED_IDS.humanWriter;
  const tags = [
    ...(post?.tags ?? []),
    ...(writer?.boundaries ?? []),
    want,
  ]
    .filter((tag, i, all) => tag && all.indexOf(tag) === i)
    .slice(0, 8);
  const handle = bio.replace(/\s+/g, " ").trim();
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
          <div className="kl-id-top">
            <span className="kl-id-status">
              <i aria-hidden="true" />
              {hint || "Open to Connect"}
            </span>
            <button type="button" className="kl-id-close" aria-label="收起" onClick={onClose}>
              <X size={14} strokeWidth={2} />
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
                  {role ? <span className="kl-id-pill">{role}</span> : null}
                </div>
                {handle ? <p className="kl-profile-handle">{handle}</p> : null}
              </div>
            </div>
            <div className="kl-id-bento">
              <div className="kl-id-cover">
                <div className="kl-id-cover-top">
                  <span>想扩</span>
                </div>
                <p className="kl-id-cover-body">{want || post?.blurb || "还没有写想扩。"}</p>
              </div>
              {tags.length > 0 ? (
                <div className="kl-tags">
                  {tags.map((tag) => (
                    <span key={tag}>{tag}</span>
                  ))}
                </div>
              ) : null}
            </div>
            {bio ? <p className="kl-profile-bio">{bio}</p> : null}
          </div>
          <div className="kl-id-dock">
            <button type="button" className="kl-id-fold" onClick={onClose}>
              收起名片
            </button>
          </div>
        </article>
      </div>
    </FramePortal>
  );
}
