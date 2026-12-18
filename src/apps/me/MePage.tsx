import { useEffect, useMemo, useRef, useState } from "react";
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

export function MePage() {
  const writers = useStoreList<Writer>("kernel_writers");
  const skins = useStoreList<Skin>("kernel_skins");
  const friendships = useStoreList<Friendship>("kuolie_friendships");
  const trials = useStoreList<KuolieTrial>("kuolie_trials");
  const rooms = useStoreList<PlayRoom>("xifang_rooms");
  const messages = useStoreList<RoomMessage>("xifang_messages");
  const worldbook = useStoreList<WorldbookEntry>("worldbook_entries");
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
  const [stack, setStack] = useState(0);
  const [editing, setEditing] = useState<Skin | "new" | null>(null);
  const photoIndex = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);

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
    for (const entry of worldbook.rows) {
      if (!entry.enabled) continue;
      cards.push({
        id: `wb-${entry.id}`,
        tag: "设定集 · 启用中",
        title: entry.title,
        desc: oneLine(entry.content),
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
  }, [worldbook.rows, trials.rows, rooms.rows, writers.rows, messages.rows, skins.rows]);

  const shownStack = workflow.length
    ? workflow.map((_, i) => workflow[(stack + i) % workflow.length]!)
    : [];

  async function persistCard(nextNick = nick, nextSign = signature, nextPhotos = photos) {
    const profile: MeProfile = {
      id: PROFILE_ID,
      nick: nextNick.trim(),
      signature: nextSign.trim(),
      photos: nextPhotos,
    };
    await meData.put(profile);
    await identity.syncHumanCard(profile.nick, profile.signature);
    writers.reload();
    profiles.reload();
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

  return (
    <AppPane appId="me">
      <header className="me-head">
        <p className="me-kicker">STUDIO · ME</p>
        <h1>我的</h1>
        <p className="lede">
          网名是皮下的你。镜中我是皮上人设。好友不等于戏里的关系。活跃窗口 = 试聊或对戏。
        </p>
      </header>

      <section className="me-card" aria-label="名片">
        <label className="field">
          昵称（网名）
          <input
            value={nick}
            onChange={(e) => setNick(e.target.value)}
            onBlur={() => void persistCard()}
            maxLength={24}
            placeholder="怎么称呼你"
          />
        </label>
        <label className="field">
          个性签名
          <textarea
            value={signature}
            onChange={(e) => setSignature(e.target.value)}
            onBlur={() => void persistCard()}
            rows={3}
            maxLength={160}
            placeholder="一两句皮下的话"
          />
        </label>
        <p className="me-photo-label">照片墙 · 三格</p>
        <div className="me-photos">
          {PHOTO_SLOTS.map((i) => {
            const src = photos[i];
            return (
              <div key={i} className="me-photo">
                {src ? <img src={src} alt={`照片 ${i + 1}`} /> : <span>空格</span>}
                <button
                  type="button"
                  className="me-photo-pick"
                  onClick={() => {
                    photoIndex.current = i;
                    fileRef.current?.click();
                  }}
                >
                  {src ? "更换" : "放入"}
                </button>
                {src ? (
                  <button type="button" className="me-photo-clear" onClick={() => void clearPhoto(i)}>
                    清除
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
        {photoError ? <p className="warn">{photoError}</p> : null}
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
          <span>正在活跃的聊天窗口</span>
        </div>
      </div>

      <div className="me-section-hd">
        <h2>Workflow</h2>
        <span>(02)</span>
      </div>
      {shownStack.length ? (
        <div className="me-stack">
          {shownStack.slice(0, 3).map((card, i) => {
            const pos = shownStack.length === 1 ? 2 : shownStack.length === 2 ? i + 1 : i;
            return (
              <button
                key={card.id}
                type="button"
                className="me-stack-card"
                data-pos={String(pos)}
                onClick={() => setStack((n) => (n + 1) % workflow.length)}
              >
                <span>{card.tag}</span>
                <strong>{card.title}</strong>
                <p>{card.desc}</p>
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
        <p className="me-board-title">镜中我</p>
        <div className="me-board">
          {mySkins.map((skin) => (
            <button key={skin.id} type="button" className="me-tile" onClick={() => setEditing(skin)}>
              {skin.avatar ? (
                <img src={skin.avatar} alt="" />
              ) : (
                <span className="me-tile-mark" aria-hidden>
                  {skin.name.slice(0, 1)}
                </span>
              )}
              <b>{skin.name}</b>
              <small>{oneLine(skin.voice || skin.mirror || skin.summary, 42)}</small>
            </button>
          ))}
          <button type="button" className="me-tile is-add" onClick={() => setEditing("new")}>
            <span className="me-tile-mark">+</span>
            <b>新的镜中我</b>
            <small>另开一张皮</small>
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
        className="scrim"
        onClick={(event) => {
          if (event.target === event.currentTarget && !busy) onClose();
        }}
      >
        <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="me-skin-title">
          <div className="dlg-body">
            <h3 id="me-skin-title">{skin ? "编辑镜中我" : "新的镜中我"}</h3>
            <p>镜中我是皮上人设，不是扩列时给人看的本人名片。</p>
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
