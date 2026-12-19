import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { cx } from '../lib/format';
import { useMotionOK, useTransition, spring } from '../hooks/useMotion';
import { useAppStore } from '../store/useAppStore';
import { MUSIC_LIMIT, useMusicStore, type MusicTrack, type PlayMode, type PlayerStyle } from '../store/useMusicStore';
import { useT } from '../i18n/useT';
import {
  captureVideoFrame,
  coverThumb,
  loadCoverVideo,
  loadTrackBlob,
  saveCoverVideo,
} from '../lib/musicStore';

const MODE_LABEL: Record<PlayMode, string> = {
  order: '顺序播放',
  shuffle: '随机播放',
  reverse: '倒序播放',
  one: '单曲循环',
};

const STYLE_LABEL: Record<PlayerStyle, string> = {
  stage: '舞台',
  vinyl: '黑胶',
  mini: '迷你',
};

const mmss = (value: number): string => {
  if (!Number.isFinite(value) || value <= 0) return '0:00';
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60);
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
};

function ModeIcon({ mode }: { mode: PlayMode }) {
  if (mode === 'shuffle') {
    return (
      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <path d="M1.6 3.4h2.2c1.1 0 1.8.4 2.5 1.3l2.2 3c.6.9 1.4 1.3 2.4 1.3h1.5M9.8 1.9l2.6 1.5-2.6 1.6M1.6 10.6h2.2c1.1 0 1.9-.4 2.5-1.3l.4-.6M9.8 12.1l2.6-1.5-2.6-1.6M8 5.9l.9-1.2c.6-.9 1.3-1.3 2.4-1.3h1.1" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (mode === 'reverse') {
    return (
      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <path d="M2 3.2h10M2 6.4h7M2 9.6h4M11.4 6.4v5.2M9.3 9.5l2.1 2.2 2.1-2.2" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (mode === 'one') {
    return (
      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <path d="M3 4.2A4.6 4.6 0 0 1 11.7 5M11 2.6v2.6H8.4M11 9.8A4.6 4.6 0 0 1 2.3 9M3 11.4V8.8h2.6" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M7 5.6v3.2M6 6.1l1-.5" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M2 3.2h10M2 6.4h10M2 9.6h6" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
      <path d="M10.8 8v3.2M9.4 10l1.4 1.4 1.4-1.4" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StyleIcon({ style }: { style: PlayerStyle }) {
  if (style === 'vinyl') {
    return (
      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <circle cx="7" cy="7" r="5.2" stroke="currentColor" strokeWidth="1.1" />
        <circle cx="7" cy="7" r="1.3" stroke="currentColor" strokeWidth="1.1" />
        <path d="M7 3.6v1.1" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
      </svg>
    );
  }
  if (style === 'mini') {
    return (
      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <rect x="1.5" y="4.4" width="11" height="5.2" rx="2.2" stroke="currentColor" strokeWidth="1.1" />
        <path d="M4 7h2.2M8 7h2" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <rect x="1.4" y="2.2" width="11.2" height="9.6" rx="2.2" stroke="currentColor" strokeWidth="1.1" />
      <rect x="3.1" y="4" width="4" height="4" rx="1" stroke="currentColor" strokeWidth="1" />
      <path d="M8.5 4.5h2.2M8.5 6.5h2.2M3.2 9.6h7.5" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}

function Equalizer({ playing }: { playing: boolean }) {
  return (
    <span className="lg-eq flex h-[11px] items-end gap-[2px]" data-on={playing} aria-hidden="true">
      <span style={{ animationDelay: '0ms' }} />
      <span style={{ animationDelay: '160ms' }} />
      <span style={{ animationDelay: '80ms' }} />
      <span style={{ animationDelay: '240ms' }} />
    </span>
  );
}

function Cover({
  track,
  videoUrl,
  className,
  spin = false,
  playing,
}: {
  track: MusicTrack | undefined;
  videoUrl: string;
  className?: string;
  spin?: boolean;
  playing: boolean;
}) {
  return (
    <div
      className={cx(
        'relative shrink-0 overflow-hidden border border-white/[0.18] bg-[linear-gradient(150deg,rgba(228,184,99,0.22),rgba(22,35,63,0.28))] shadow-[0_10px_26px_-14px_rgba(3,7,18,0.7)]',
        spin ? 'rounded-full' : 'rounded-2xl',
        className,
      )}
    >
      {track?.videoCover && videoUrl ? (
        <video
          src={videoUrl}
          muted
          loop
          autoPlay
          playsInline
          preload="metadata"
          className="h-full w-full object-cover"
          aria-hidden="true"
        />
      ) : track?.cover ? (
        <img src={track.cover} alt="" className="h-full w-full object-cover" draggable={false} />
      ) : (
        <div className="grid h-full w-full place-items-center text-[rgb(var(--lg-fg-rgb)/0.4)]">
          <svg width="40%" height="40%" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M9 18V6.8l9-1.8v10.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="6.6" cy="18" r="2.4" stroke="currentColor" strokeWidth="1.4" />
            <circle cx="15.6" cy="15.2" r="2.4" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </div>
      )}
      {playing && !spin && (
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-[#F3DCA8]/[0.28]"
          animate={{ opacity: [0.25, 0.6, 0.25] }}
          transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
    </div>
  );
}

export function MusicWidget() {
  const tracks = useMusicStore((state) => state.tracks);
  const currentId = useMusicStore((state) => state.currentId);
  const style = useMusicStore((state) => state.style);
  const mode = useMusicStore((state) => state.mode);
  const volume = useMusicStore((state) => state.volume);
  const addFiles = useMusicStore((state) => state.addFiles);
  const removeTrack = useMusicStore((state) => state.removeTrack);
  const clear = useMusicStore((state) => state.clear);
  const setCurrent = useMusicStore((state) => state.setCurrent);
  const setStyle = useMusicStore((state) => state.setStyle);
  const setMode = useMusicStore((state) => state.setMode);
  const setVolume = useMusicStore((state) => state.setVolume);
  const updateTrack = useMusicStore((state) => state.updateTrack);
  const pushToast = useAppStore((state) => state.pushToast);
  const tr = useT();

  const ok = useMotionOK();
  const t = useTransition(spring);
  const audioRef = useRef<HTMLAudioElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const coverFileRef = useRef<HTMLInputElement>(null);
  const coverTarget = useRef<string | null>(null);

  const [playing, setPlaying] = useState(false);
  const [url, setUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [listOpen, setListOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [coverNonce, setCoverNonce] = useState(0);

  const current = tracks.find((track) => track.id === currentId);
  const listIndex = Math.max(0, tracks.findIndex((track) => track.id === currentId));
  const pct = duration > 0 ? Math.min(100, (progress / duration) * 100) : 0;

  useEffect(() => {
    if (tracks.length === 0) setPlaying(false);
    if (tracks.length > 0 && !tracks.some((track) => track.id === currentId)) {
      setCurrent(tracks[0].id);
    }
  }, [tracks, currentId, setCurrent]);

  /** 换歌时从 IndexedDB 取回大文件，顺手把视频封面也挂上 */
  useEffect(() => {
    let alive = true;
    let audioUrl = '';
    let coverUrl = '';
    setProgress(0);
    setDuration(useMusicStore.getState().tracks.find((track) => track.id === currentId)?.duration ?? 0);
    // 先清掉上一首的视频封面，避免新歌加载期间还挂着旧画面（旧 URL 已在清理函数里 revoke）
    setVideoUrl('');
    if (!currentId) {
      setUrl('');
      return () => undefined;
    }
    void (async () => {
      const blob = await loadTrackBlob(currentId);
      if (!alive || !blob) return;
      audioUrl = URL.createObjectURL(blob);
      setUrl(audioUrl);
      if (current?.videoCover) {
        // 新数据里视频曲目只存一份：COVERS 没有就直接拿曲目本身的视频文件当封面
        const video = (await loadCoverVideo(currentId).catch(() => null)) ?? blob;
        if (alive) {
          coverUrl = URL.createObjectURL(video);
          setVideoUrl(coverUrl);
        }
      }
    })();
    return () => {
      alive = false;
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      if (coverUrl) URL.revokeObjectURL(coverUrl);
    };
  }, [currentId, current?.videoCover, coverNonce]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.volume = volume;
  }, [volume, url]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !url) return;
    if (playing) {
      void audio.play().catch(() => setPlaying(false));
    } else {
      audio.pause();
    }
  }, [playing, url]);

  const importList = async (files: FileList | File[]) => {
    if (importing) return;
    setImporting(true);
    try {
      const result = await addFiles(files);
      pushToast({
        title: result.added > 0 ? `已加入 ${result.added} 首` : '没有加入新音乐',
        detail: result.message,
        tone: result.added > 0 ? 'ok' : 'info',
      });
    } catch (error) {
      pushToast({ title: '导入失败', detail: error instanceof Error ? error.message : String(error), tone: 'error' });
    } finally {
      setImporting(false);
    }
  };

  const toggle = () => {
    if (!current) {
      if (tracks[0]) {
        setCurrent(tracks[0].id);
        setPlaying(true);
      } else {
        fileRef.current?.click();
      }
      return;
    }
    setPlaying((value) => !value);
  };

  const step = (direction: 1 | -1, auto = false) => {
    if (tracks.length === 0) return;
    if (auto && mode === 'one') {
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = 0;
        void audio.play().catch(() => setPlaying(false));
      }
      return;
    }
    if (mode === 'shuffle' && tracks.length > 1) {
      let index = listIndex;
      while (index === listIndex) index = Math.floor(Math.random() * tracks.length);
      setCurrent(tracks[index].id);
      setPlaying(true);
      return;
    }
    const delta = mode === 'reverse' ? -direction : direction;
    const next = (listIndex + delta + tracks.length) % tracks.length;
    setCurrent(tracks[next].id);
    setPlaying(true);
  };

  const cycleMode = () => {
    const order: PlayMode[] = ['order', 'shuffle', 'reverse', 'one'];
    setMode(order[(order.indexOf(mode) + 1) % order.length]);
  };

  const cycleStyle = () => {
    const order: PlayerStyle[] = ['stage', 'vinyl', 'mini'];
    setStyle(order[(order.indexOf(style) + 1) % order.length]);
  };

  const pickCover = (id: string) => {
    coverTarget.current = id;
    coverFileRef.current?.click();
  };

  const stylePicker = (
    <div className="flex items-center gap-[3px] rounded-full border border-white/[0.12] bg-white/[0.06] p-[2px]">
      {(['stage', 'vinyl', 'mini'] as PlayerStyle[]).map((value) => (
        <button
          key={value}
          type="button"
          onClick={() => setStyle(value)}
          aria-pressed={style === value}
          className={cx(
            'rounded-full px-2 py-[2px] text-[9px] transition-colors duration-300',
            style === value ? 'bg-[#E4B863]/[0.22] text-[#F3DCA8]' : 'text-[rgb(var(--lg-fg-rgb)/0.5)] hover:text-[rgb(var(--lg-fg-rgb)/0.85)]',
          )}
        >
          {STYLE_LABEL[value]}
        </button>
      ))}
    </div>
  );

  const header = (
    <div className="flex shrink-0 items-center gap-1.5">
      <p className="shrink-0 text-[9.5px] font-medium uppercase tracking-[0.18em] text-[rgb(var(--lg-fg-rgb)/0.5)]">Music</p>
      <Equalizer playing={playing} />
      <div className="ml-auto flex items-center gap-1">
        <button
          type="button"
          onClick={cycleStyle}
          title={`播放器样式：${STYLE_LABEL[style]}（点击切换）`}
          aria-label={`切换播放器样式，当前${STYLE_LABEL[style]}`}
          className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.52)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb)/0.9)]"
        >
          <StyleIcon style={style} />
        </button>
        <button
          type="button"
          onClick={() => setListOpen(true)}
          title={`播放列表（${tracks.length}）`}
          aria-label={`打开播放列表，共 ${tracks.length} 首`}
          className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.52)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb)/0.9)]"
        >
          <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M2 3.2h8M2 6.6h8M2 10h5" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
            <path d="M11.4 7.4v3.8" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
            <circle cx="10.1" cy="11.2" r="1.3" stroke="currentColor" strokeWidth="1.1" />
          </svg>
        </button>
      </div>
    </div>
  );

  const progressBar = (
    <div className="relative mt-1.5 h-[14px] shrink-0">
      <div className="absolute left-0 right-0 top-[5px] h-[3px] overflow-hidden rounded-full bg-white/[0.14]">
        <div
          className="h-full rounded-full bg-[linear-gradient(90deg,rgba(243,220,168,0.75),#E4B863)]"
          style={{ width: `${pct}%`, transition: 'width 220ms linear' }}
        />
      </div>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-[2px] h-[9px] w-[9px] -translate-x-1/2 rounded-full bg-[#F3DCA8] shadow-[0_0_0_3px_rgba(228,184,99,0.18)]"
        style={{ left: `${pct}%`, transition: 'left 220ms linear' }}
      />
      <input
        type="range"
        min={0}
        max={Math.max(1, duration)}
        step={0.1}
        value={Math.min(progress, duration || 1)}
        onChange={(event) => {
          const value = Number(event.target.value);
          setProgress(value);
          if (audioRef.current) audioRef.current.currentTime = value;
        }}
        aria-label="播放进度"
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </div>
  );

  const transport = (compact = false) => (
    <div className="flex items-center gap-1">
      {!compact && (
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={tracks.length < 2}
          aria-label="上一首"
          className="grid h-6 w-6 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.62)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))] disabled:opacity-30"
        >
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M9.4 2.2 4.2 6l5.2 3.8V2.2ZM2.6 2.4v7.2" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
      <motion.button
        type="button"
        onClick={toggle}
        whileTap={ok ? { scale: 0.9 } : undefined}
        aria-label={playing ? '暂停' : '播放'}
        className={cx(
          'grid place-items-center rounded-full border border-[#F3DCA8]/[0.35] bg-[#E4B863]/[0.2] text-[#F7E7BE] shadow-[0_6px_18px_-10px_rgba(228,184,99,0.6)] transition-colors duration-300 hover:bg-[#E4B863]/[0.3]',
          compact ? 'h-6 w-6' : 'h-[30px] w-[30px]',
        )}
      >
        <AnimatePresence mode="wait" initial={false}>
          {playing ? (
            <motion.svg
              key="pause"
              width="11"
              height="11"
              viewBox="0 0 12 12"
              fill="none"
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
              transition={t}
              aria-hidden="true"
            >
              <rect x="2.6" y="2.2" width="2.4" height="7.6" rx="1" fill="currentColor" />
              <rect x="7" y="2.2" width="2.4" height="7.6" rx="1" fill="currentColor" />
            </motion.svg>
          ) : (
            <motion.svg
              key="play"
              width="11"
              height="11"
              viewBox="0 0 12 12"
              fill="none"
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
              transition={t}
              aria-hidden="true"
            >
              <path d="M3.4 2.3 9.6 6l-6.2 3.7V2.3Z" fill="currentColor" />
            </motion.svg>
          )}
        </AnimatePresence>
      </motion.button>
      <button
        type="button"
        onClick={() => step(1)}
        disabled={tracks.length < 2}
        aria-label="下一首"
        className="grid h-6 w-6 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.62)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))] disabled:opacity-30"
      >
        <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="M2.6 2.2 7.8 6 2.6 9.8V2.2ZM9.4 2.4v7.2" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {!compact && (
        <button
          type="button"
          onClick={cycleMode}
          title={`${MODE_LABEL[mode]}（点击切换）`}
          aria-label={`播放模式：${MODE_LABEL[mode]}，点击切换`}
          className="grid h-6 w-6 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.5)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[#F3DCA8]"
        >
          <ModeIcon mode={mode} />
        </button>
      )}
    </div>
  );

  const titleBlock = (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={current?.id ?? 'empty'}
        initial={ok ? { opacity: 0, y: 5 } : false}
        animate={{ opacity: 1, y: 0 }}
        exit={ok ? { opacity: 0, y: -4 } : undefined}
        transition={t}
        className="min-w-0"
      >
        <p className="truncate text-[13px] font-medium leading-tight text-[rgb(var(--lg-fg-rgb))]" title={current?.title}>
          {current?.title ?? '还没有音乐'}
        </p>
        <p className="mt-[2px] truncate text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.5)]">
          {current ? `${current.artist}${current.format ? ` · ${current.format.toUpperCase()}` : ''}` : '把歌拖进来，或选择文件'}
        </p>
      </motion.div>
    </AnimatePresence>
  );

  return (
    <GlassCard
      className="relative flex h-full w-full flex-col overflow-hidden p-3.5"
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node)) return;
        setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (event.dataTransfer?.files?.length) void importList(event.dataTransfer.files);
      }}
      data-music-playing={playing}
    >
      <div
        className={cx(
          'pointer-events-none absolute inset-0 rounded-[inherit] border transition-colors duration-300',
          dragging ? 'border-[#E4B863]/[0.55] bg-[#E4B863]/[0.06]' : 'border-transparent',
        )}
        aria-hidden="true"
      />

      {tracks.length === 0 ? (
        <div className="flex h-full min-h-0 flex-col">
          {header}
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2">
            <div className="grid h-10 w-10 place-items-center rounded-2xl border border-white/[0.14] bg-white/[0.06] text-[rgb(var(--lg-fg-rgb)/0.45)]">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M9 18V6.8l9-1.8v10.2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="6.6" cy="18" r="2.3" stroke="currentColor" strokeWidth="1.3" />
                <circle cx="15.6" cy="15.2" r="2.3" stroke="currentColor" strokeWidth="1.3" />
              </svg>
            </div>
            <p className="text-[11px] text-[rgb(var(--lg-fg-rgb)/0.62)]">把音乐或视频拖进来</p>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="rounded-full border border-[#E4B863]/[0.35] bg-[#E4B863]/[0.12] px-3 py-1 text-[10.5px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.2]"
            >
              选择本地文件
            </button>
            <p className="text-[8.5px] text-[rgb(var(--lg-fg-rgb)/0.34)]">MP3 / FLAC / WAV / M4A / OGG / OPUS / 视频</p>
          </div>
        </div>
      ) : style === 'mini' ? (
        <div className="flex h-full min-h-0 flex-col justify-center">
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={toggle} aria-label={playing ? '暂停' : '播放'} className="shrink-0">
              <Cover track={current} videoUrl={videoUrl} playing={playing} className="h-9 w-9" />
            </button>
            <button type="button" onClick={() => setListOpen(true)} className="min-w-0 flex-1 text-left" aria-label="打开播放列表">
              {titleBlock}
            </button>
            <div className="flex shrink-0 items-center gap-0.5">
              {transport(true)}
              <button
                type="button"
                onClick={cycleStyle}
                aria-label={`切换播放器样式，当前${STYLE_LABEL[style]}`}
                title={`播放器样式：${STYLE_LABEL[style]}（点击切换）`}
                className="grid h-6 w-6 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.5)] hover:bg-white/[0.1] hover:text-[#F3DCA8]"
              >
                <StyleIcon style={style} />
              </button>
              <button
                type="button"
                onClick={() => setListOpen(true)}
                aria-label="播放列表"
                className="grid h-6 w-6 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.5)] hover:bg-white/[0.1]"
              >
                <svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                  <path d="M2 3.2h9M2 6.6h9M2 10h5.5" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          </div>
          <div className="mt-1.5">{progressBar}</div>
        </div>
      ) : style === 'vinyl' ? (
        <div className="flex h-full min-h-0 flex-col">
          {header}
          <div className="mt-1.5 flex min-h-0 flex-1 items-center gap-3">
            <div className="relative shrink-0" style={{ height: 'min(100%, 136px)', aspectRatio: '1' }}>
              <div className="lg-music-disc relative aspect-square w-full rounded-full border border-white/[0.18] bg-[radial-gradient(circle_at_30%_25%,rgba(243,220,168,0.24),rgba(10,16,28,0.5))] p-[9%] shadow-[0_14px_30px_-16px_rgba(3,7,18,0.8)]">
                <Cover track={current} videoUrl={videoUrl} playing={false} spin className="h-full w-full" />
                <span className="pointer-events-none absolute left-1/2 top-1/2 h-[9px] w-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/[0.3] bg-[#0B1322]/[0.7]" aria-hidden="true" />
              </div>
              <motion.span
                aria-hidden="true"
                className="absolute -right-1 -top-2 origin-top-left"
                animate={{ rotate: playing ? 24 : 0 }}
                transition={t}
              >
                <span className="block h-[26px] w-[2px] rounded-full bg-[linear-gradient(180deg,rgba(243,220,168,0.9),rgba(243,220,168,0.25))]" />
                <span className="absolute -left-[3px] top-[24px] h-[6px] w-[8px] rounded-[2px] bg-[#E4B863]/[0.8]" />
              </motion.span>
            </div>
            <div className="flex min-w-0 flex-1 flex-col justify-center">
              {titleBlock}
              <p className="mt-[3px] text-[8px] tabular-nums text-[rgb(var(--lg-fg-rgb)/0.38)]">
                {mmss(progress)} / {mmss(duration)}
              </p>
              {progressBar}
              <div className="mt-1 flex items-center">
                {transport()}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex h-full min-h-0 flex-col">
          {header}
          <div className="mt-1.5 flex min-h-0 flex-1 items-center gap-3">
            <button type="button" onClick={toggle} aria-label={playing ? '暂停' : '播放'} className="shrink-0" style={{ height: 'min(100%, 132px)', aspectRatio: '1' }}>
              <Cover track={current} videoUrl={videoUrl} playing={playing} className="h-full w-full" />
            </button>
            <div className="flex min-w-0 flex-1 flex-col justify-center">
              {titleBlock}
              <p className="mt-[3px] text-[8px] tabular-nums text-[rgb(var(--lg-fg-rgb)/0.38)]">
                {mmss(progress)} / {mmss(duration)} · 第 {listIndex + 1} / {tracks.length} 首
              </p>
              {progressBar}
              <div className="mt-0.5 flex items-center">
                {transport()}
              </div>
            </div>
          </div>
        </div>
      )}

      <audio
        ref={audioRef}
        src={url || undefined}
        preload="metadata"
        onTimeUpdate={(event) => setProgress(event.currentTarget.currentTime || 0)}
        onLoadedMetadata={(event) => {
          const value = event.currentTarget.duration;
          if (Number.isFinite(value) && value > 0) {
            setDuration(value);
            if (current && Math.abs((current.duration || 0) - value) > 1) updateTrack(current.id, { duration: Math.round(value) });
          }
        }}
        onEnded={() => step(1, true)}
        onError={() => setPlaying(false)}
      />

      <input
        ref={fileRef}
        type="file"
        multiple
        accept="audio/*,video/*,.mp3,.flac,.wav,.m4a,.aac,.ogg,.oga,.opus,.webm,.mp4,.mov"
        className="hidden"
        aria-label="选择本地音乐或视频"
        onChange={(event) => {
          // 先把 FileList 拷成数组再清空 value：清空后原 FileList 会变成空，
          // 直接把它传给异步导入会一首歌都读不到。
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (files.length) void importList(files);
        }}
      />

      <input
        ref={coverFileRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        aria-label="为这首歌设置封面"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          const id = coverTarget.current;
          event.target.value = '';
          coverTarget.current = null;
          if (!file || !id) return;
          try {
            if (file.type.startsWith('video/')) {
              const frame = await captureVideoFrame(file);
              await saveCoverVideo(id, file);
              updateTrack(id, { cover: frame.cover, videoCover: true });
              pushToast({ title: '视频封面已设置', detail: '播放时会轻轻循环', tone: 'ok' });
            } else {
              const cover = await coverThumb(file);
              if (!cover) throw new Error('这张图读不出来');
              updateTrack(id, { cover, videoCover: false });
              pushToast({ title: '封面已更新', tone: 'ok' });
            }
            setCoverNonce((value) => value + 1);
          } catch (error) {
            pushToast({ title: '封面设置失败', detail: error instanceof Error ? error.message : String(error), tone: 'error' });
          }
        }}
      />

      <AnimatePresence>
        {listOpen && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={t}
            className="absolute inset-0 z-30 flex flex-col rounded-[inherit] bg-[#0B1322]/[0.9] p-3 backdrop-blur-xl"
            role="dialog"
            aria-label="播放列表"
          >
            <div className="flex shrink-0 items-center gap-2">
              <p className="text-[11px] font-medium text-white/85">播放列表</p>
              <span
                data-music-quota={tracks.length}
                data-music-limit={MUSIC_LIMIT}
                title={
                  tracks.length >= MUSIC_LIMIT
                    ? tr('music.quotaFull', { used: tracks.length, limit: MUSIC_LIMIT })
                    : tracks.length / MUSIC_LIMIT >= 0.85
                      ? tr('music.quotaNear', { used: tracks.length, limit: MUSIC_LIMIT })
                      : tr('music.limitNotice', { limit: MUSIC_LIMIT })
                }
                className={cx(
                  'tnum text-[9px]',
                  tracks.length >= MUSIC_LIMIT ? 'text-[#FFB4A8]' : tracks.length / MUSIC_LIMIT >= 0.85 ? 'text-[#F3DCA8]' : 'text-white/35',
                )}
              >
                {tr('music.quota', { used: tracks.length, limit: MUSIC_LIMIT })}
              </span>
              {tracks.length / MUSIC_LIMIT >= 0.85 && (
                <span data-music-quota-warning="true" className="text-[8.5px] text-[#F3DCA8]">
                  {tracks.length >= MUSIC_LIMIT
                    ? tr('music.quotaFull', { used: tracks.length, limit: MUSIC_LIMIT })
                    : tr('music.quotaNear', { used: tracks.length, limit: MUSIC_LIMIT })}
                </span>
              )}
              <div className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={importing}
                  className="rounded-full border border-white/[0.16] px-2 py-[3px] text-[9px] text-white/70 transition-colors duration-300 hover:bg-white/[0.12] disabled:opacity-40"
                >
                  {importing ? '导入中…' : '添加'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!confirmClear) {
                      setConfirmClear(true);
                      window.setTimeout(() => setConfirmClear(false), 2600);
                      return;
                    }
                    setConfirmClear(false);
                    setPlaying(false);
                    await clear();
                    setListOpen(false);
                    pushToast({ title: '播放列表已清空', tone: 'info' });
                  }}
                  className={cx(
                    'rounded-full border px-2 py-[3px] text-[9px] transition-colors duration-300',
                    confirmClear
                      ? 'border-[#FFB4A8]/[0.4] bg-[#FFB4A8]/[0.12] text-[#FFB4A8]'
                      : 'border-white/[0.12] text-white/45 hover:bg-white/[0.1]',
                  )}
                >
                  {confirmClear ? '再点清空' : '清空'}
                </button>
                <button
                  type="button"
                  onClick={() => setListOpen(false)}
                  aria-label="关闭播放列表"
                  className="grid h-5 w-5 place-items-center rounded-full text-white/55 hover:bg-white/[0.12] hover:text-white"
                >
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                    <path d="m2 2 6 6M8 2 2 8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
            </div>

            <ul className="mt-2 min-h-0 flex-1 space-y-[2px] overflow-y-auto pr-[2px]">
              {tracks.map((track, index) => (
                <li key={track.id}>
                  <div
                    className={cx(
                      'group flex items-center gap-2 rounded-lg px-1.5 py-[4px] transition-colors duration-200',
                      track.id === currentId ? 'bg-[#E4B863]/[0.14]' : 'hover:bg-white/[0.07]',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (track.id === currentId) {
                          setPlaying((value) => !value);
                        } else {
                          setCurrent(track.id);
                          setPlaying(true);
                        }
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      aria-label={`播放 ${track.title}`}
                    >
                      <span className="w-[13px] shrink-0 text-right text-[8px] tabular-nums text-white/35">
                        {track.id === currentId && playing ? '▶' : index + 1}
                      </span>
                      <span className="h-6 w-6 shrink-0 overflow-hidden rounded-[5px] border border-white/[0.12] bg-white/[0.06]">
                        {track.cover ? (
                          <img src={track.cover} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <span className="grid h-full w-full place-items-center text-[8px] text-white/35">♪</span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[10.5px] font-medium text-white">{track.title}</span>
                        <span className="block truncate text-[8.5px] text-white/[0.5]">{track.artist}</span>
                      </span>
                      <span className="shrink-0 text-[8.5px] tabular-nums text-white/[0.4]">{mmss(track.duration)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => pickCover(track.id)}
                      title="换封面（图片或视频）"
                      aria-label={`为 ${track.title} 设置封面`}
                      className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-white/35 opacity-0 transition-opacity duration-200 hover:bg-white/[0.1] hover:text-white/80 group-hover:opacity-100 focus:opacity-100"
                    >
                      <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                        <rect x="1.2" y="2" width="9.6" height="8" rx="2" stroke="currentColor" strokeWidth="1.1" />
                        <circle cx="4" cy="4.7" r="0.9" fill="currentColor" />
                        <path d="m2.4 8.8 2.4-2.4 1.8 1.7 1.4-1.2 2.2 1.9" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeTrack(track.id)}
                      aria-label={`从列表移除 ${track.title}`}
                      className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-white/30 opacity-0 transition-opacity duration-200 hover:bg-white/[0.1] hover:text-[#FFB4A8] group-hover:opacity-100 focus:opacity-100"
                    >
                      <svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                        <path d="m2 2 6 6M8 2 2 8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                      </svg>
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-2 flex shrink-0 flex-wrap items-center gap-2 border-t border-white/[0.08] pt-2">
              {stylePicker}
              <button
                type="button"
                onClick={cycleMode}
                aria-label={`播放模式：${MODE_LABEL[mode]}，点击切换`}
                title={`${MODE_LABEL[mode]}（点击切换）`}
                className="flex items-center gap-1 rounded-full border border-white/[0.12] bg-white/[0.06] px-2 py-[3px] text-[9px] text-white/65 transition-colors duration-300 hover:border-[#E4B863]/[0.4] hover:text-[#F3DCA8]"
              >
                <ModeIcon mode={mode} />
                {MODE_LABEL[mode]}
              </button>
              <div className="ml-auto flex items-center gap-1.5">
                <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="text-white/40">
                  <path d="M2 4.4v3.2l2.2 1.6V2.8L2 4.4ZM5.4 2.4v7.2L9 7.6V4.4L5.4 2.4Z" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
                  <path d="M10.4 4.4a2.4 2.4 0 0 1 0 3.2" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
                </svg>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={volume}
                  onChange={(event) => setVolume(Number(event.target.value))}
                  aria-label="音量"
                  className="h-1 w-[58px] cursor-pointer accent-[#E4B863]"
                />
              </div>
            </div>
            <p className="mt-1 shrink-0 text-[8px] leading-relaxed text-white/25">
              本地文件只存在这台电脑的浏览器里；视频文件会以画面作封面、声音照常播放。
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </GlassCard>
  );
}