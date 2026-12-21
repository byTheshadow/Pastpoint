import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Pencil } from "../../ui/icons";
import { AppPane } from "@apps/_shared/AppPane";
import { useStoreList } from "@apps/_shared/useStore";
import { identity } from "@kernel/identity";
import { createId } from "@kernel/ids";
import type { SkinId } from "@kernel/ids";
import type {
  Friendship,
  KuolieTrial,
  MeProfile,
  PlayRoom,
  RoomMessage,
  Skin,
  WorldbookBook,
  WorldbookEntry,
  Writer,
} from "@kernel/models";
import { SEED_IDS } from "@kernel/seed";
import { FramePortal } from "../../ui/FramePortal";
import { emptyPhotos, meData, photoToDataUrl, PROFILE_ID } from "./data";

type WorkflowCard = {
  id: string;
  tag: string;
  title: string;
  desc: string;
};

const PHOTO_SLOTS = [0, 1, 2] as const;
const PHOTO_CHIP = ["照片一", "照片二", "照片三"] as const;

export function MePage() {
  const writers = useStoreList<Writer>("kernel_writers");
  const skins = useStoreList<Skin>("kernel_skins");
  const friendships = useStoreList<Friendship>("kuolie_friendships");
  const trials = useStoreList<KuolieTrial>("kuolie_trials");
  const rooms = useStoreList<PlayRoom>("xifang_rooms");
  const messages = useStoreList<RoomMessage>("xifang_messages");
  const worldbook = useStoreList<WorldbookEntry>("worldbook_entries");
  const books = useStoreList<WorldbookBook>("worldbook_books");
  const profiles = useStoreList<MeProfile>("me_profile");

  const me = writers.rows.find((w) => w.id === SEED_IDS.humanWriter);
  const mySkins = useMemo(
    () => skins.rows.filter((s) => s.writerId === SEED_IDS.humanWriter),
    [skins.rows],
  );

  const stored = profiles.rows.find((row) => row.id === PROFILE_ID);
  const [nick, setNick] = useState("");
  const [signature, setSignature] = useState("");
  const [photos, setPhotos] = useState<MeProfile["photos"]>(emptyPhotos());
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [slot, setSlot] = useState<(typeof PHOTO_SLOTS)[number]>(0);
  const [stack, setStack] = useState(0);
  const [editing, setEditing] = useState<Skin | "new" | null>(null);
  const [heroEdit, setHeroEdit] = useState(false);
  const [peeling, setPeeling] = useState(false);
  const photoIndex = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const heroRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setNick(stored?.nick ?? me?.cn ?? "");
    setSignature(stored?.signature ?? me?.bio ?? "");
    setPhotos(stored?.photos ?? emptyPhotos());
  }, [stored, me?.cn, me?.bio]);

  const friendCount = friendships.rows.filter(
    (row) => row.writerA === SEED_IDS.humanWriter || row.writerB === SEED_IDS.humanWriter,
  ).length;

  const activeTrials = trials.rows.filter(
    (row) =>
      row.status === "active" &&
      (row.writerA === SEED_IDS.humanWriter || row.writerB === SEED_IDS.humanWriter),
  );
  const openRooms = rooms.rows.filter((row) => row.status === "open");
  const windowCount = activeTrials.length + openRooms.length;

  const workflow = useMemo(() => {
    const cards: WorkflowCard[] = [];
    const byBook = new Map<string, WorldbookEntry[]>();
    for (const entry of worldbook.rows) {
      if (!entry.enabled) continue;
      const key = entry.bookId || "_";
      const list = byBook.get(key) ?? [];
      list.push(entry);
      byBook.set(key, list);
    }
    for (const [bookId, list] of byBook) {
      const book = books.rows.find((row) => row.id === bookId);
      cards.push({
        id: `wb-${bookId}`,
        tag: "设定集 · 启用中",
        title: book?.title ?? list[0]?.title ?? "世界书",
        desc: list.map((entry) => entry.title).join(" · "),
      });
    }
    for (const trial of activeTrials) {
      const otherId = trial.writerA === SEED_IDS.humanWriter ? trial.writerB : trial.writerA;
      const other = writers.rows.find((w) => w.id === otherId);
      const lines = [...(trial.lines ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const last = lines.slice(-2);
      cards.push({
        id: `trial-${trial.id}`,
        tag: "试聊 · 活跃窗口",
        title: other ? `与 ${other.cn}` : "试聊",
        desc: last.length ? last.map((line) => oneLine(line.body)).join(" / ") : "还没有句子。",
      });
    }
    for (const room of openRooms) {
      const thread = messages.rows
        .filter((msg) => msg.roomId === room.id)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const last = thread.slice(-2);
      const names = [room.leftSkinId, room.rightSkinId]
        .map((id) => skins.rows.find((s) => s.id === id)?.name)
        .filter(Boolean)
        .join(" · ");
      cards.push({
        id: `room-${room.id}`,
        tag: room.stage === "try" ? "对戏 · 试戏" : "对戏 · 正式场",
        title: names || room.relation,
        desc: last.length ? last.map((msg) => oneLine(msg.body)).join(" / ") : "窗子开着，还没落字。",
      });
    }
    return cards;
  }, [worldbook.rows, books.rows, trials.rows, rooms.rows, writers.rows, messages.rows, skins.rows]);

  const shownStack = workflow.length
    ? workflow.map((_, i) => workflow[(stack + i) % workflow.length]!)
    : [];

  const heroPhoto = photos[slot];
  const archiveScroll = mySkins.length > 6;

  async function persistCard(nextNick = nick, nextSign = signature, nextPhotos = photos) {
    const profile: MeProfile = {
      id: PROFILE_ID,
      nick: nextNick.trim(),
      signature: nextSign.trim(),
      photos: nextPhotos,
      dismissedAppNoticeIds: stored?.dismissedAppNoticeIds,
      promptedTrialIds: stored?.promptedTrialIds,
    };
    await meData.put(profile);
    await identity.syncHumanCard(profile.nick, profile.signature);
    writers.reload();
    profiles.reload();
  }

  function openPicker(index: number) {
    photoIndex.current = index;
    fileRef.current?.click();
  }

  async function pickPhoto(index: number, file: File | undefined) {
    if (!file) return;
    setPhotoError(null);
    try {
      const url = await photoToDataUrl(file);
      const next = [...photos] as MeProfile["photos"];
      next[index] = url;
      setPhotos(next);
      await persistCard(nick, signature, next);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : String(err));
    }
  }

  async function clearPhoto(index: number) {
    const next = [...photos] as MeProfile["photos"];
    next[index] = null;
    setPhotos(next);
    await persistCard(nick, signature, next);
  }

  function tiltHero(event: PointerEvent<HTMLElement>) {
    const el = heroRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = el.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    el.style.transform = `perspective(900px) rotateY(${x * 6}deg) rotateX(${-y * 6}deg)`;
  }

  function untiltHero() {
    if (heroRef.current) heroRef.current.style.transform = "";
  }

  return (
    <AppPane appId="me">
      <section
        ref={heroRef}
        className={heroEdit ? "me-hero is-edit" : "me-hero"}
        aria-label="名片"
        onClick={() => setHeroEdit(true)}
        onPointerMove={tiltHero}
        onPointerLeave={untiltHero}
      >
        <i className="me-mist a" aria-hidden />
        <i className="me-mist b" aria-hidden />
        <svg className="me-chrome" viewBox="0 0 64 64" aria-hidden>
          <defs>
            <linearGradient id="meChrome" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="30%" stopColor="#cbd5e1" />
              <stop offset="50%" stopColor="#3b82f6" />
              <stop offset="75%" stopColor="#f8fafc" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
          </defs>
          <path
            d="M32 2 C34 22 42 30 62 32 C42 34 34 42 32 62 C30 42 22 34 2 32 C22 30 30 22 32 2 Z"
            fill="url(#meChrome)"
            stroke="#ffffff"
            strokeWidth="1.5"
          />
        </svg>

        <div className="me-hero-top">
          <div className="me-hero-info">
            <label className="me-nick-field">
              <span className="visually-hidden">网名</span>
              <Pencil size={12} className="me-edit-ico" strokeWidth={2} aria-hidden="true" />
              <input
                className="me-nick"
                value={nick}
                onChange={(e) => setNick(e.target.value)}
                onBlur={() => void persistCard()}
                maxLength={24}
                placeholder="网名"
                readOnly={!heroEdit}
              />
            </label>
            <label className="me-sign-field">
              <span className="visually-hidden">个性签名</span>
              <Pencil size={12} className="me-edit-ico" strokeWidth={2} aria-hidden="true" />
              <textarea
                className="me-sign"
                value={signature}
                onChange={(e) => setSignature(e.target.value)}
                onBlur={() => void persistCard()}
                rows={2}
                maxLength={160}
                placeholder="一两句皮下的话"
                readOnly={!heroEdit}
              />
            </label>
          </div>
        </div>

        <div className="me-photos" aria-label="照片格">
          {PHOTO_SLOTS.map((i) => (
            <button
              key={i}
              type="button"
              className={slot === i ? "me-frame is-on" : "me-frame"}
              onClick={() => {
                setSlot(i);
                openPicker(i);
              }}
              aria-label={photos[i] ? `更换${PHOTO_CHIP[i]}` : `放入${PHOTO_CHIP[i]}`}
            >
              <span className="me-frame-canvas">
                {photos[i] ? (
                  <img src={photos[i]!} alt="" />
                ) : (
                  <span className="me-frame-empty">{PHOTO_CHIP[i]}</span>
                )}
              </span>
            </button>
          ))}
        </div>
        {heroPhoto ? (
          <button type="button" className="me-clear" onClick={() => void clearPhoto(slot)}>
            清除这格
          </button>
        ) : null}
        {photoError ? <p className="warn">{photoError}</p> : null}
        <p className="me-role">
          <span className="me-dot" aria-hidden />
          皮下的你 · 不是扩列名片
        </p>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            void pickPhoto(photoIndex.current, file);
          }}
        />
      </section>

      <div className="me-section-hd">
        <h2>Overview</h2>
        <span>(01)</span>
      </div>
      <div className="me-stats">
        <div className="me-stat">
          <strong>{mySkins.length}</strong>
          <span>镜中我</span>
        </div>
        <div className="me-stat">
          <strong>{friendCount}</strong>
          <span>好友</span>
        </div>
        <div className="me-stat">
          <strong>{windowCount}</strong>
          <span>活跃窗口</span>
        </div>
      </div>

      <div className="me-section-hd">
        <h2>Workflow · 点击切换</h2>
        <span>(02)</span>
      </div>
      {shownStack.length ? (
        <div className={peeling ? "me-stack is-peel" : "me-stack"}>
          {shownStack.slice(0, 3).map((card, i) => {
            const pos = shownStack.length === 1 ? 2 : shownStack.length === 2 ? i + 1 : i;
            return (
              <button
                key={card.id}
                type="button"
                className="me-stack-card me-ticket"
                data-pos={String(pos)}
                onClick={() => {
                  if (workflow.length < 2) return;
                  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                  if (reduce) {
                    setStack((n) => (n + 1) % workflow.length);
                    return;
                  }
                  setPeeling(true);
                  window.setTimeout(() => {
                    setStack((n) => (n + 1) % workflow.length);
                    setPeeling(false);
                  }, 320);
                }}
              >
                <span className="me-ticket-stub" aria-hidden="true">
                  <span className="me-stack-tag">{card.tag}</span>
                  <i className="me-ticket-barcode" />
                </span>
                <span className="me-ticket-body">
                  <strong>{card.title}</strong>
                  <p>{card.desc}</p>
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="empty me-empty">还没有启用的设定，也没有开着的试聊或对戏窗。</p>
      )}

      <div className="me-section-hd">
        <h2>Archive</h2>
        <span>(03)</span>
      </div>
      <div className="me-board-wrap">
        <p className="me-board-title">
          <span aria-hidden>✳</span>
          镜中我
        </p>
        <div className={archiveScroll ? "me-board is-scroll" : "me-board"}>
          {mySkins.map((skin) => (
            <button key={skin.id} type="button" className="me-tile" onClick={() => setEditing(skin)}>
              {skin.avatar ? (
                <img src={skin.avatar} alt="" />
              ) : (
                <span className="me-tile-mark" aria-hidden>
                  {skin.name.slice(0, 1)}
                </span>
              )}
              <b className="me-tile-label">{skin.name}</b>
            </button>
          ))}
          <button type="button" className="me-tile is-add" onClick={() => setEditing("new")}>
            <span className="me-tile-mark">+</span>
            <b className="me-tile-label">新的镜中我</b>
          </button>
        </div>
      </div>

      {editing ? (
        <SkinDialog
          skin={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            skins.reload();
            setEditing(null);
          }}
        />
      ) : null}
    </AppPane>
  );
}

function oneLine(text: string, max = 72) {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

function SkinDialog({
  skin,
  onClose,
  onSaved,
}: {
  skin: Skin | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(skin?.name ?? "");
  const [voice, setVoice] = useState(skin?.voice ?? "");
  const [mirror, setMirror] = useState(skin?.mirror ?? "");
  const [avatar, setAvatar] = useState(skin?.avatar ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("先写皮的名字。");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next: Skin = {
        id: skin?.id ?? createId<SkinId>("skn"),
        writerId: SEED_IDS.humanWriter,
        name: trimmed,
        summary: oneLine(mirror || voice || trimmed, 48),
        voice: voice.trim(),
        isMain: skin?.isMain ?? false,
        mirror: mirror.trim() || undefined,
        avatar: avatar || undefined,
      };
      await identity.putSkin(next);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FramePortal>
      <div
        className="scrim me-scrim"
        onClick={(event) => {
          if (event.target === event.currentTarget && !busy) onClose();
        }}
      >
        <div className="dlg me-dlg" role="dialog" aria-modal="true" aria-labelledby="me-skin-title">
          <div className="dlg-body">
            <p className="me-dlg-kicker">镜中我</p>
            <h3 id="me-skin-title">{skin ? "编辑这张皮" : "新的镜中我"}</h3>
            <p>皮上人设。不是扩列时给人看的本人名片。</p>
            <label className="field">
              名字
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} />
            </label>
            <label className="field">
              声口
              <input value={voice} onChange={(e) => setVoice(e.target.value)} maxLength={80} />
            </label>
            <label className="field">
              镜中我
              <textarea
                value={mirror}
                onChange={(e) => setMirror(e.target.value)}
                rows={5}
                placeholder="这张皮怎么说话、记得什么"
              />
            </label>
            <div className="me-avatar-row">
              {avatar ? <img src={avatar} alt="" className="me-avatar-preview" /> : null}
              <button type="button" className="pill" onClick={() => fileRef.current?.click()}>
                {avatar ? "更换头像" : "加入头像"}
              </button>
              {avatar ? (
                <button type="button" className="pill" onClick={() => setAvatar("")}>
                  去掉
                </button>
              ) : null}
            </div>
            {error ? <p className="dlg-error">{error}</p> : null}
          </div>
          <div className="r">
            <button type="button" className="pill" disabled={busy} onClick={onClose}>
              取消
            </button>
            <button type="button" className="pill pri" disabled={busy} onClick={() => void save()}>
              收下
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              void photoToDataUrl(file)
                .then(setAvatar)
                .catch((err) => setError(err instanceof Error ? err.message : String(err)));
            }}
          />
        </div>
      </div>
    </FramePortal>
  );
}

export default MePage;
