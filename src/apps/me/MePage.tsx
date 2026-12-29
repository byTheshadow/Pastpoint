import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { AppPane } from "@apps/_shared/AppPane";
import { combineStoreStatus, StoreGate, useStoreList } from "@apps/_shared/useStore";
import { useRoomPreviews } from "@apps/_shared/useRoomPreviews";
import { identity } from "@kernel/identity";
import { createId } from "@kernel/ids";
import type { SkinId } from "@kernel/ids";
import type {
  Friendship,
  KuolieTrial,
  MeProfile,
  PlayRoom,
  Skin,
  WorldbookBook,
  WorldbookEntry,
  Writer,
} from "@kernel/models";
import { SEED_IDS } from "@kernel/seed";
import {
  packSkinFields,
  SKIN_PLACEHOLDERS,
  skinBackground,
  skinExtra,
  skinHistory,
} from "@kernel/skin";
import { FramePortal } from "../../ui/FramePortal";
import { BUILTIN_AVATARS, resolveBuiltinAvatar } from "../../ui/builtinAvatars";
import "./builtin-avatars.css";
import { emptyPhotos, meData, photoToDataUrl, PROFILE_ID } from "./data";

type WorkflowCard = {
  id: string;
  tag: string;
  title: string;
  desc: string;
};

const PHOTO_SLOTS = [0, 1, 2] as const;
const PLAZA_SLOT = ["第1张", "第2张", "第3张"] as const;
const ARCHIVE_PAGE = 9;

export function MePage() {
  const writers = useStoreList<Writer>("kernel_writers");
  const skins = useStoreList<Skin>("kernel_skins");
  const friendships = useStoreList<Friendship>("kuolie_friendships");
  const trials = useStoreList<KuolieTrial>("kuolie_trials");
  const rooms = useStoreList<PlayRoom>("xifang_rooms");
  const messages = useRoomPreviews(rooms.rows.filter(room => room.status === "open").map(room => room.id), 2);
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
  const [plazaAvatar, setPlazaAvatar] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [slot, setSlot] = useState<(typeof PHOTO_SLOTS)[number]>(0);
  const [stack, setStack] = useState(0);
  const [editing, setEditing] = useState<Skin | "new" | null>(null);
  const [heroEdit, setHeroEdit] = useState(false);
  const [peeling, setPeeling] = useState(false);
  const [archivePage, setArchivePage] = useState(0);
  const photoIndex = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const plazaFileRef = useRef<HTMLInputElement>(null);
  const heroRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setNick(stored?.nick ?? me?.cn ?? "");
    setSignature(stored?.signature ?? me?.bio ?? "");
    setPhotos(stored?.photos ?? emptyPhotos());
    setPlazaAvatar(resolveBuiltinAvatar(stored?.plazaAvatar) ?? null);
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
  const storeStatus = combineStoreStatus(
    writers.status,
    skins.status,
    friendships.status,
    trials.status,
    rooms.status,
    messages.status,
    worldbook.status,
    books.status,
    profiles.status,
  );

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

  const archiveItems = useMemo(
    () => [...mySkins.map((skin) => ({ kind: "skin" as const, skin })), { kind: "add" as const }],
    [mySkins],
  );
  const archivePages = Math.max(1, Math.ceil(archiveItems.length / ARCHIVE_PAGE));
  const archiveSlice = archiveItems.slice(
    archivePage * ARCHIVE_PAGE,
    archivePage * ARCHIVE_PAGE + ARCHIVE_PAGE,
  );

  const heroPhoto = photos[slot];
  const plazaFromSlot = plazaAvatar
    ? (PHOTO_SLOTS.find((i) => photos[i] === plazaAvatar) ?? null)
    : null;

  async function persistCard(
    nextNick = nick,
    nextSign = signature,
    nextPhotos = photos,
    nextPlaza = plazaAvatar,
  ) {
    const profile: MeProfile = {
      id: PROFILE_ID,
      nick: nextNick.trim(),
      signature: nextSign.trim(),
      photos: nextPhotos,
      plazaAvatar: nextPlaza,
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
      const prev = next[index];
      next[index] = url;
      setPhotos(next);
      const nextPlaza = plazaAvatar && plazaAvatar === prev ? url : plazaAvatar;
      if (nextPlaza !== plazaAvatar) setPlazaAvatar(nextPlaza);
      await persistCard(nick, signature, next, nextPlaza);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : String(err));
    }
  }

  async function clearPhoto(index: number) {
    const next = [...photos] as MeProfile["photos"];
    const prev = next[index];
    next[index] = null;
    setPhotos(next);
    const nextPlaza = plazaAvatar && plazaAvatar === prev ? null : plazaAvatar;
    if (nextPlaza !== plazaAvatar) setPlazaAvatar(nextPlaza);
    await persistCard(nick, signature, next, nextPlaza);
  }

  async function useSlotAsPlaza(index: number) {
    const url = photos[index];
    if (!url) {
      plazaFileRef.current?.click();
      return;
    }
    setPlazaAvatar(url);
    await persistCard(nick, signature, photos, url);
  }

  async function pickPlaza(file: File | undefined) {
    if (!file) return;
    setPhotoError(null);
    try {
      const url = await photoToDataUrl(file);
      setPlazaAvatar(url);
      await persistCard(nick, signature, photos, url);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : String(err));
    }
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
      <div className="me-ambient" aria-hidden>
        <i className="me-blob a" />
        <i className="me-blob b" />
        <i className="me-blob c" />
      </div>

      <StoreGate
        status={storeStatus}
        onRetry={() => {
          writers.reload();
          skins.reload();
          friendships.reload();
          trials.reload();
          rooms.reload();
          messages.reload();
          worldbook.reload();
          books.reload();
          profiles.reload();
        }}
      >
      <p className="me-about" aria-hidden="true">
        about Me
      </p>
      <section
        ref={heroRef}
        className={heroEdit ? "me-hero is-edit" : "me-hero"}
        aria-label="名片"
        onClick={() => setHeroEdit(true)}
        onPointerMove={tiltHero}
        onPointerLeave={untiltHero}
      >
        <div className="me-hero-bar">
          <div className="me-win">
            <i className="me-win-dot d1" />
            <i className="me-win-dot d2" />
            <i className="me-win-dot d3" />
            <span className="me-card-pill">CARD · 01</span>
          </div>
          <button
            type="button"
            className="me-edit-hint"
            onClick={(event) => {
              event.stopPropagation();
              if (heroEdit) {
                void persistCard().then(() => setHeroEdit(false));
                return;
              }
              setHeroEdit(true);
            }}
          >
            {heroEdit ? (
              "完成"
            ) : (
              <>
                <svg
                  className="me-edit-star"
                  viewBox="0 0 64 64"
                  width="14"
                  height="14"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path
                    fill="currentColor"
                    d="M32 2 C34 22 42 30 62 32 C42 34 34 42 32 62 C30 42 22 34 2 32 C22 30 30 22 32 2 Z"
                  />
                </svg>
                编辑
              </>
            )}
          </button>
        </div>

        <div className="me-hero-info">
          <label className="me-nick-field">
            <span className="visually-hidden">网名</span>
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

        <div className="me-photos" aria-label="照片格">
          {PHOTO_SLOTS.map((i) => {
            const isPlaza = plazaAvatar != null && photos[i] === plazaAvatar;
            return (
              <button
                key={i}
                type="button"
                className={[
                  "me-frame",
                  slot === i ? "is-on" : "",
                  isPlaza ? "is-plaza" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={(event) => {
                  event.stopPropagation();
                  setSlot(i);
                  openPicker(i);
                }}
                aria-label={photos[i] ? "更换这格照片" : "放入照片"}
              >
                <span className="me-frame-canvas">
                  {photos[i] ? (
                    <img src={photos[i]!} alt="" />
                  ) : (
                    <span className="me-frame-empty" />
                  )}
                </span>
                {isPlaza ? <span className="me-slot-chip is-plaza">扩列</span> : null}
              </button>
            );
          })}
        </div>

        {heroEdit ? (
          <div className="me-plaza">
            {plazaAvatar ? (
              <img src={plazaAvatar} alt="" className="me-plaza-preview" />
            ) : (
              <span className="me-plaza-preview is-empty" aria-hidden />
            )}
            <div className="me-plaza-copy">
              <p>这张用于扩列的头像</p>
              <p>从三格选一张，或另传一张压缩图。</p>
              <div className="me-plaza-acts">
                {PHOTO_SLOTS.map((i) => (
                  <button
                    key={i}
                    type="button"
                    className={plazaFromSlot === i ? "me-plaza-btn is-on" : "me-plaza-btn"}
                    disabled={!photos[i]}
                    onClick={(event) => {
                      event.stopPropagation();
                      void useSlotAsPlaza(i);
                    }}
                  >
                    {PLAZA_SLOT[i]}
                  </button>
                ))}
                <button
                  type="button"
                  className="me-plaza-btn"
                  onClick={(event) => {
                    event.stopPropagation();
                    plazaFileRef.current?.click();
                  }}
                >
                  另传
                </button>
              </div>
            </div>
            <div className="builtin-avatar-picker" onClick={event => event.stopPropagation()}>
              <span>内置头像</span>
              <div className="builtin-avatar-grid">
                {BUILTIN_AVATARS.map(avatar => <button key={avatar.id} type="button"
                  className={plazaAvatar === avatar.src ? "is-selected" : ""}
                  aria-pressed={plazaAvatar === avatar.src}
                  onClick={() => {
                    setPhotoError(null);
                    void persistCard(nick, signature, photos, avatar.src).then(() => setPlazaAvatar(avatar.src))
                      .catch(error => setPhotoError(error instanceof Error ? error.message : "保存失败"));
                  }}>
                  <img src={avatar.src} alt="" /><span>{avatar.name}</span>
                </button>)}
              </div>
            </div>
          </div>
        ) : null}

        {heroPhoto ? (
          <button
            type="button"
            className="me-clear"
            onClick={(event) => {
              event.stopPropagation();
              void clearPhoto(slot);
            }}
          >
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
        <input
          ref={plazaFileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            void pickPlaza(file);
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
        <div className="me-board-hd">
          <p className="me-board-title">
            <span aria-hidden>✳</span>
            镜中我
          </p>
          {archivePages > 1 ? (
            <span className="me-board-page">
              {archivePage + 1} / {archivePages} 页
            </span>
          ) : null}
        </div>
        <div className="me-board">
          {archiveSlice.map((item) =>
            item.kind === "add" ? (
              <button
                key="add"
                type="button"
                className="me-tile is-add"
                onClick={() => setEditing("new")}
              >
                <span className="me-tile-mark">+</span>
                <b className="me-tile-label">新的镜中我</b>
              </button>
            ) : (
              <button
                key={item.skin.id}
                type="button"
                className="me-tile"
                onClick={() => setEditing(item.skin)}
              >
                {item.skin.avatar ? (
                  <img src={item.skin.avatar} alt="" />
                ) : (
                  <span className="me-tile-mark" aria-hidden>
                    {item.skin.name.slice(0, 1)}
                  </span>
                )}
                <b className="me-tile-label">{item.skin.name}</b>
              </button>
            ),
          )}
        </div>
        {archivePages > 1 ? (
          <div className="me-board-dots">
            {Array.from({ length: archivePages }, (_, i) => (
              <button
                key={i}
                type="button"
                className={i === archivePage ? "me-dot-page is-on" : "me-dot-page"}
                aria-label={`第 ${i + 1} 页`}
                onClick={() => setArchivePage(i)}
              />
            ))}
          </div>
        ) : null}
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
      </StoreGate>
    </AppPane>
  );
}

function oneLine(text: string, max = 72) {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

type SkinPane = "name" | "background" | "history" | "extra";

const SKIN_PANES: { id: SkinPane; label: string }[] = [
  { id: "name", label: "名字" },
  { id: "background", label: "背景" },
  { id: "history", label: "经历" },
  { id: "extra", label: "补充" },
];

export function SkinDialog({
  skin,
  onClose,
  onSaved,
}: {
  skin: Skin | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(skin?.name ?? "");
  const [background, setBackground] = useState(skin ? skinBackground(skin) : "");
  const [history, setHistory] = useState(skin ? skinHistory(skin) : "");
  const [extra, setExtra] = useState(skin ? skinExtra(skin) : "");
  const [avatar, setAvatar] = useState(skin?.avatar ?? "");
  const [pane, setPane] = useState<SkinPane>("name");
  const [sheetBusy, setSheetBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const backgroundRef = useRef<HTMLTextAreaElement>(null);
  const historyRef = useRef<HTMLTextAreaElement>(null);
  const extraRef = useRef<HTMLTextAreaElement>(null);

  function goPane(next: SkinPane) {
    setPane(next);
    requestAnimationFrame(() => {
      if (next === "name") nameRef.current?.focus();
      else if (next === "background") backgroundRef.current?.focus();
      else if (next === "history") historyRef.current?.focus();
      else extraRef.current?.focus();
    });
  }

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("先写皮的名字。");
      return;
    }
    setSheetBusy(true);
    setError(null);
    try {
      const next = packSkinFields({
        id: skin?.id ?? createId<SkinId>("skn"),
        writerId: SEED_IDS.humanWriter,
        name: trimmed,
        background,
        history,
        extra,
        avatar: avatar || undefined,
        isMain: skin?.isMain ?? false,
      });
      await identity.putSkin(next);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSheetBusy(false);
    }
  }

  async function pickAvatar(file: File | undefined) {
    if (!file) return;
    setSheetBusy(true);
    setError(null);
    try {
      setAvatar(await photoToDataUrl(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSheetBusy(false);
    }
  }

  return (
    <FramePortal>
      <div
        className="scrim me-scrim"
        onClick={(event) => {
          if (event.target === event.currentTarget && !sheetBusy) onClose();
        }}
      >
        <div className="me-sheet" role="dialog" aria-modal="true" aria-labelledby="me-skin-title">
          <div className="me-sheet-handle" aria-hidden />
          <div className="me-sheet-hd">
            <h3 id="me-skin-title">
              <span aria-hidden>❖</span>
              镜中我 · 设定编辑器
            </h3>
            <button
              type="button"
              className="me-sheet-close"
              disabled={sheetBusy}
              onClick={onClose}
              aria-label="关闭"
            >
              ×
            </button>
          </div>

          <div className="me-studio-canvas">
            <div className="me-studio-top">
              <div className="me-swatch" aria-hidden>
                <span className="me-swatch-cell is-solid is-on" />
                <span className="me-swatch-cell is-grad" />
                <span className="me-swatch-cell is-slash" />
              </div>
              <div className="me-marquee" aria-hidden />
            </div>

            <div className="me-studio-stage">
              <div className="me-tool-rail">
                <button
                  type="button"
                  className="me-tool-btn"
                  disabled={sheetBusy}
                  title="上传立绘"
                  aria-label="上传立绘"
                  onClick={() => fileRef.current?.click()}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M19 11l-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11z" />
                    <path d="M5 2l5 5" />
                    <path d="M20 14s2 2.2 2 3.5a2 2 0 0 1-4 0c0-1.3 2-3.5 2-3.5z" />
                  </svg>
                </button>
                <button
                  type="button"
                  className={pane === "name" ? "me-tool-btn is-on" : "me-tool-btn"}
                  disabled={sheetBusy}
                  title="名字"
                  aria-label="编辑名字"
                  onClick={() => goPane("name")}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M2 22l1-1h3l9-9" />
                    <path d="M3 21v-3l9-9" />
                    <path d="M15 6l3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3L15 6z" />
                  </svg>
                </button>
                <button
                  type="button"
                  className={pane === "background" ? "me-tool-btn is-on" : "me-tool-btn"}
                  disabled={sheetBusy}
                  title="背景"
                  aria-label="编辑背景"
                  onClick={() => goPane("background")}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <circle cx="12" cy="12" r="9" />
                    <circle cx="12" cy="12" r="3" strokeDasharray="2 2" />
                  </svg>
                </button>
              </div>

              <button
                type="button"
                className="me-transform"
                disabled={sheetBusy}
                onClick={() => fileRef.current?.click()}
              >
                <span className="me-pen" aria-hidden>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M12 19l7-7 3 3-7 7-3-3z" />
                    <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
                    <circle cx="11" cy="11" r="2" />
                  </svg>
                </span>
                <span className="me-handle h-tl" />
                <span className="me-handle h-tc" />
                <span className="me-handle h-tr" />
                <span className="me-handle h-ml" />
                <span className="me-handle h-mr" />
                <span className="me-handle h-bl" />
                <span className="me-handle h-bc" />
                <span className="me-handle h-br" />
                <span className="me-transform-inner">
                  {avatar ? (
                    <img src={avatar} alt="" />
                  ) : (
                    <span className="me-studio-prompt">
                      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--blue)" strokeWidth="1.8">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="17 8 12 3 7 8" />
                        <line x1="12" y1="3" x2="12" y2="15" />
                      </svg>
                      <strong>点击上传立绘 / 形象</strong>
                      <span>会压缩后保存</span>
                    </span>
                  )}
                </span>
              </button>

              <div className="me-tool-rail">
                <button
                  type="button"
                  className={pane === "history" ? "me-tool-btn is-on" : "me-tool-btn"}
                  disabled={sheetBusy}
                  title="经历"
                  aria-label="编辑经历"
                  onClick={() => goPane("history")}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <ellipse cx="12" cy="10" rx="8" ry="5" />
                    <path d="M8 14c-2 2-2 5 0 7" />
                  </svg>
                </button>
                <button
                  type="button"
                  className={pane === "extra" ? "me-tool-btn is-on" : "me-tool-btn"}
                  disabled={sheetBusy}
                  title="补充"
                  aria-label="编辑补充"
                  onClick={() => goPane("extra")}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M18 3a2.8 2.8 0 0 1 4 4L9 20l-5 1 1-5L18 3z" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="me-tool-btn"
                  disabled={sheetBusy || !avatar}
                  title="去掉立绘"
                  aria-label="去掉立绘"
                  onClick={() => setAvatar("")}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M5 20h14" />
                    <path d="M10 14h4l1-5a3 3 0 1 0-6 0l1 5z" />
                    <rect x="4" y="14" width="16" height="3" rx="1" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="me-studio-meta">
              <div className="me-studio-code">（ {name.trim() || "未"} ）</div>
              <div className="me-ps-menu" role="tablist" aria-label="镜中我四栏">
                {SKIN_PANES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={pane === item.id}
                    className={pane === item.id ? "me-ps-item is-on" : "me-ps-item"}
                    disabled={sheetBusy}
                    onClick={() => goPane(item.id)}
                  >
                    <span>{item.label}</span>
                    <span aria-hidden>J</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="me-studio-form">
            {pane === "name" ? (
              <label className="me-studio-field">
                名字
                <input
                  ref={nameRef}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={24}
                  placeholder={SKIN_PLACEHOLDERS.name}
                />
              </label>
            ) : null}
            {pane === "background" ? (
              <label className="me-studio-field">
                背景
                <textarea
                  ref={backgroundRef}
                  value={background}
                  onChange={(e) => setBackground(e.target.value)}
                  rows={4}
                  placeholder={SKIN_PLACEHOLDERS.background}
                />
              </label>
            ) : null}
            {pane === "history" ? (
              <label className="me-studio-field">
                经历
                <textarea
                  ref={historyRef}
                  value={history}
                  onChange={(e) => setHistory(e.target.value)}
                  rows={4}
                  placeholder={SKIN_PLACEHOLDERS.history}
                />
              </label>
            ) : null}
            {pane === "extra" ? (
              <label className="me-studio-field">
                补充
                <textarea
                  ref={extraRef}
                  value={extra}
                  onChange={(e) => setExtra(e.target.value)}
                  rows={4}
                  placeholder={SKIN_PLACEHOLDERS.extra}
                />
              </label>
            ) : null}
            {error ? <p className="dlg-error">{error}</p> : null}
            <button
              type="button"
              className="me-sheet-save"
              disabled={sheetBusy}
              onClick={() => void save()}
            >
              {sheetBusy ? "请稍等…" : "收下这张镜中我"}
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
              void pickAvatar(file);
            }}
          />
        </div>
      </div>
    </FramePortal>
  );
}

export default MePage;
