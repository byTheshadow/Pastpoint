/**
 * 扩列/试聊看人设名片。这一轮只拆文件，视觉另开一轮再改。
 */
import { X } from "../../ui/icons";
import { FramePortal } from "../../ui/FramePortal";
import { WriterMark } from "../../ui/WriterMark";
import type { KuoliePost, Writer } from "@kernel/models";

export function NameCard({
  post,
  writer,
  onClose,
}: {
  post?: KuoliePost;
  writer?: Writer;
  onClose: () => void;
}) {
  if (!post && !writer) return null;
  const cn = writer?.cn || post?.cn || "写作者";
  const bio = writer?.bio || post?.blurb || post?.body || "";
  const role = writer?.style;
  const hint = writer?.onlineHint;
  const writerId = writer?.id || post?.writerId || "writer";
  const tags = [
    ...(post?.tags ?? []),
    ...(writer?.boundaries ?? []),
    post?.want,
  ].filter((tag, i, all) => tag && all.indexOf(tag) === i).slice(0, 8);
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
            {hint ? (
              <span className="kl-id-status">
                <i aria-hidden="true" />
                {hint}
              </span>
            ) : (
              <span />
            )}
            <button type="button" className="kl-close" aria-label="收起" onClick={onClose}>
              <X size={14} strokeWidth={2} />
            </button>
          </div>
          <div className="kl-id-hero">
            <div className="kl-disc" aria-hidden="true">
              <i className="kl-disc-ring" />
              <span className="kl-disc-inner">
                <WriterMark writerId={writerId} size={64} delay={80} />
              </span>
            </div>
            <div className="kl-id-copy">
              <h2 id="name-card-title">{cn}</h2>
              {role ? <p className="kl-id-role">{role}</p> : null}
            </div>
          </div>
          {bio ? <p className="kl-profile-bio">{bio}</p> : null}
          {tags.length > 0 ? (
            <div className="kl-tags">
              {tags.map((tag, i) => (
                <span key={tag} className={i % 2 === 0 ? "tilt-l" : "tilt-r"}>
                  {tag}
                </span>
              ))}
            </div>
          ) : null}
          <button type="button" className="kl-btn kl-btn-ghost kl-sheet-done" onClick={onClose}>
            收起
          </button>
        </article>
      </div>
    </FramePortal>
  );
}
