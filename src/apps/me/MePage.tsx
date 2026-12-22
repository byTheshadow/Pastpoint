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
import {
  packSkinFields,
  SKIN_PLACEHOLDERS,
  skinBackground,
  skinExtra,
  skinHistory,
} from "@kernel/skin";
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
const ARCHIVE_PAGE = 9;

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
    setPlazaAvatar(stored?.plazaAvatar ?? null);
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
          <span className="me-edit-hint">
            <Pencil size={12} className="me-edit-ico" strokeWidth={2} aria-hidden="true" />
            编辑
          </span>
        </div>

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
                <span className={isPlaza ? "me-slot-chip is-plaza" : "me-slot-chip"}>
                  {isPlaza ? "扩列" : PHOTO_CHIP[i]}
                </span>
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
              <p>这张用于扩列</p>
              <p>从三格选一张，或另传一张压缩图。</p>
              <div className="me-plaza-acts">
                {PHOTO_SLOTS.map((i) => (
                  <button
                    key={i}
                    type="button"
                    className={plazaFromSlot === i ? "me-plaza-btn is-on" : "me-plaza-btn"}
                    disabled={!photos[i]}
                    onClick={() => void useSlotAsPlaza(i)}
                  >
                    {PHOTO_CHIP[i]}
                  </button>
                ))}
                <button
                  type="button"
                  className="me-plaza-btn"
                  onClick={() => plazaFileRef.current?.click()}
                >
                  另传
                </button>
              </div>
            </div>
          </div>
        ) : null}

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
  const [background, setBackground] = useState(skin ? skinBackground(skin) : "");
  const [history, setHistory] = useState(skin ? skinHistory(skin) : "");
  const [extra, setExtra] = useState(skin ? skinExtra(skin) : "");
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
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={24}
                placeholder={SKIN_PLACEHOLDERS.name}
              />
            </label>
            <label className="field">
              背景
              <textarea
                value={background}
                onChange={(e) => setBackground(e.target.value)}
                rows={3}
                placeholder={SKIN_PLACEHOLDERS.background}
              />
            </label>
            <label className="field">
              经历
              <textarea
                value={history}
                onChange={(e) => setHistory(e.target.value)}
                rows={3}
                placeholder={SKIN_PLACEHOLDERS.history}
              />
            </label>
            <label className="field">
              补充
              <textarea
                value={extra}
                onChange={(e) => setExtra(e.target.value)}
                rows={3}
                placeholder={SKIN_PLACEHOLDERS.extra}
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
