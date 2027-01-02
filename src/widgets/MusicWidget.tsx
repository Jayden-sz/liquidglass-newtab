import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
import {
  CROSSFADE_MAX_SEC,
  crossfadeDurationSec,
  equalPowerGains,
  nextTrackId,
  shouldAutoCrossfade,
} from '../lib/musicCrossfade';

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

type ByteSpectrum = Parameters<AnalyserNode['getByteFrequencyData']>[0];

interface AudioGraph {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  analyser: AnalyserNode;
}

interface OldPlaybackSnapshot {
  url: string;
  time: number;
  duration: number;
}

interface CrossfadeDeck {
  audio: HTMLAudioElement;
  raf: number;
}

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

/** 实时音频频谱：直接改 DOM transform，不触发 React 重渲染 */
function Equalizer({ playing, analyserRef }: { playing: boolean; analyserRef: { current: AnalyserNode | null } }) {
  const ok = useMotionOK();
  const barsRef = useRef<Array<HTMLSpanElement | null>>([]);
  const smoothRef = useRef([0.18, 0.34, 0.24, 0.3, 0.18]);

  useEffect(() => {
    const bars = barsRef.current.filter((node): node is HTMLSpanElement => Boolean(node));
    if (bars.length === 0) return undefined;

    let raf = 0;
    let cancelled = false;
    let spectrum: ByteSpectrum | null = null;
    const applyStatic = () => {
      const idle = [0.2, 0.42, 0.28, 0.36, 0.2];
      bars.forEach((bar, index) => {
        bar.style.transform = `scaleY(${idle[index] ?? 0.24})`;
      });
    };

    if (!playing || !ok) {
      if (!playing) {
        smoothRef.current = [0.18, 0.34, 0.24, 0.3, 0.18];
        applyStatic();
      }
      return undefined;
    }

    const ranges: Array<[number, number]> = [
      [1, 4],
      [4, 9],
      [9, 18],
      [18, 31],
      [31, 56],
    ];
    let lastFrame = 0;

    const render = (now: number) => {
      if (cancelled) return;
      if (now - lastFrame >= 30) {
        lastFrame = now;
        const analyser = analyserRef.current;
        let analysed = false;
        if (analyser) {
          if (!spectrum || spectrum.length !== analyser.frequencyBinCount) {
            spectrum = new Uint8Array(analyser.frequencyBinCount) as ByteSpectrum;
          }
          analyser.getByteFrequencyData(spectrum);
          let energy = 0;
          for (let i = 0; i < spectrum.length; i += 1) energy += spectrum[i];
          analysed = energy > 12;
          for (let bar = 0; bar < bars.length; bar += 1) {
            const [start, end] = ranges[bar];
            let sum = 0;
            let count = 0;
            for (let bin = start; bin <= end && bin < spectrum.length; bin += 1) {
              sum += spectrum[bin];
              count += 1;
            }
            const avg = count > 0 ? sum / count / 255 : 0;
            // 放大小音量段落，让低电平也有可见起伏
            const target = Math.min(1, Math.pow(avg * 2.35 + 0.08, 0.72));
            smoothRef.current[bar] = smoothRef.current[bar] * 0.52 + target * 0.48;
            const scale = 0.22 + smoothRef.current[bar] * 1.12;
            bars[bar].style.transform = `scaleY(${scale.toFixed(3)})`;
          }
        }
        if (!analysed) {
          // 无法采样时仍给出与音频节奏感相近的呼吸起伏，不让图标僵死
          for (let bar = 0; bar < bars.length; bar += 1) {
            const phase = now / 250 + bar * 1.37;
            const target = 0.34 + 0.36 * (0.5 + 0.5 * Math.sin(phase)) + 0.12 * Math.abs(Math.sin(phase * 0.63));
            smoothRef.current[bar] = smoothRef.current[bar] * 0.55 + target * 0.45;
            const scale = 0.22 + smoothRef.current[bar] * 1.05;
            bars[bar].style.transform = `scaleY(${scale.toFixed(3)})`;
          }
        }
      }
      raf = window.requestAnimationFrame(render);
    };
    raf = window.requestAnimationFrame(render);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
      applyStatic();
    };
  }, [analyserRef, ok, playing]);

  return (
    <span
      className="lg-eq flex h-[16px] items-end gap-[2.5px]"
      data-on={playing}
      aria-hidden="true"
    >
      {[0, 1, 2, 3, 4].map((index) => (
        <span
          key={index}
          ref={(node) => {
            barsRef.current[index] = node;
          }}
          style={{ transform: `scaleY(${0.2 + index * 0.03})` }}
        />
      ))}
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
        spin ? 'rounded-full' : 'rounded-[18px]',
        className,
      )}
    >
      {track?.videoCover && videoUrl ? (
        <video
          src={videoUrl}
          poster={track.cover}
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
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,0.14),transparent_38%,rgba(3,7,18,0.18))]"
      />
      {playing && !spin && (
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[18px] ring-1 ring-inset ring-[#F3DCA8]/[0.3]"
          animate={{ opacity: [0.25, 0.65, 0.25] }}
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
  const playing = useMusicStore((state) => state.playing);
  const addFiles = useMusicStore((state) => state.addFiles);
  const removeTrack = useMusicStore((state) => state.removeTrack);
  const clear = useMusicStore((state) => state.clear);
  const setCurrent = useMusicStore((state) => state.setCurrent);
  const setStyle = useMusicStore((state) => state.setStyle);
  const setMode = useMusicStore((state) => state.setMode);
  const setVolume = useMusicStore((state) => state.setVolume);
  const setPlaying = useMusicStore((state) => state.setPlaying);
  const updateTrack = useMusicStore((state) => state.updateTrack);
  const pushToast = useAppStore((state) => state.pushToast);
  const tr = useT();

  const ok = useMotionOK();
  const t = useTransition(spring);
  const audioRef = useRef<HTMLAudioElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const coverFileRef = useRef<HTMLInputElement>(null);
  const coverTarget = useRef<string | null>(null);
  const graphRef = useRef<AudioGraph | null>(null);
  const graphFailedRef = useRef(false);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const oldDecksRef = useRef<CrossfadeDeck[]>([]);
  const urlRef = useRef('');
  const progressRef = useRef(0);
  const durationRef = useRef(0);
  const volumeRef = useRef(volume);
  const loadedTrackIdRef = useRef<string | null>(null);
  const pendingFadeMsRef = useRef(0);
  const pendingOldRef = useRef<OldPlaybackSnapshot | null>(null);
  const autoCrossfadeArmedRef = useRef(true);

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
  const statusText = playing ? '正在播放' : '已暂停';

  const stopOldDecks = useCallback(() => {
    for (const deck of oldDecksRef.current) {
      window.cancelAnimationFrame(deck.raf);
      try {
        deck.audio.pause();
        deck.audio.removeAttribute('src');
        deck.audio.load();
      } catch {
        // 已经释放的音频节点忽略即可
      }
    }
    oldDecksRef.current = [];
  }, []);

  const startOldDeck = useCallback(
    (snapshot: OldPlaybackSnapshot, fadeMs: number) => {
      if (!snapshot.url) return;
      stopOldDecks();
      const audio = new Audio(snapshot.url);
      audio.preload = 'auto';
      const startVolume = Math.min(1, Math.max(0, volumeRef.current));
      audio.volume = startVolume;
      const deck: CrossfadeDeck = { audio, raf: 0 };
      oldDecksRef.current.push(deck);

      const drop = () => {
        window.cancelAnimationFrame(deck.raf);
        const index = oldDecksRef.current.indexOf(deck);
        if (index >= 0) oldDecksRef.current.splice(index, 1);
        try {
          audio.pause();
          audio.removeAttribute('src');
          audio.load();
        } catch {
          // ignore
        }
      };

      let started = false;
      const begin = () => {
        if (started || !oldDecksRef.current.includes(deck)) return;
        started = true;
        try {
          if (Number.isFinite(snapshot.time) && snapshot.time > 0) audio.currentTime = snapshot.time;
        } catch {
          // 元数据尚未就绪时直接从 0 开始
        }
        void audio
          .play()
          .then(() => {
            if (!oldDecksRef.current.includes(deck)) return;
            const startedAt = performance.now();
            const tick = (now: number) => {
              if (!oldDecksRef.current.includes(deck)) return;
              const p = Math.min(1, (now - startedAt) / Math.max(120, fadeMs));
              const { out } = equalPowerGains(p);
              audio.volume = Math.min(1, Math.max(0, startVolume * out));
              if (p < 1) deck.raf = window.requestAnimationFrame(tick);
              else drop();
            };
            deck.raf = window.requestAnimationFrame(tick);
          })
          .catch(drop);
      };
      audio.addEventListener('loadedmetadata', begin, { once: true });
      audio.addEventListener('error', drop, { once: true });
      if (audio.readyState >= 1) begin();
    },
    [stopOldDecks],
  );

  const ensureGraph = useCallback((): AudioGraph | null => {
    if (graphRef.current) return graphRef.current;
    if (graphFailedRef.current) return null;
    const audio = audioRef.current;
    const Ctor =
      typeof window !== 'undefined'
        ? window.AudioContext ??
          (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!audio || !Ctor) {
      graphFailedRef.current = true;
      return null;
    }
    try {
      const ctx = new Ctor();
      const source = ctx.createMediaElementSource(audio);
      const gain = ctx.createGain();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.72;
      gain.gain.value = 0.0001;
      source.connect(gain);
      gain.connect(analyser);
      analyser.connect(ctx.destination);
      audio.volume = 1;
      graphRef.current = { ctx, source, gain, analyser };
      analyserRef.current = analyser;
      return graphRef.current;
    } catch {
      graphFailedRef.current = true;
      return null;
    }
  }, []);

  const primeAudio = useCallback(() => {
    const graph = ensureGraph();
    if (graph && graph.ctx.state === 'suspended') {
      void graph.ctx.resume().catch(() => undefined);
    }
  }, [ensureGraph]);

  const preparePrimaryFade = useCallback(() => {
    const graph = graphRef.current;
    const audio = audioRef.current;
    if (graph) {
      const now = graph.ctx.currentTime;
      graph.gain.gain.cancelScheduledValues(now);
      graph.gain.gain.setValueAtTime(0.0001, now);
    } else if (audio) {
      audio.volume = Math.min(1, Math.max(0, volumeRef.current));
    }
  }, []);

  const fadeInPrimary = useCallback((fadeMs: number) => {
    const graph = graphRef.current;
    const audio = audioRef.current;
    const target = Math.min(1, Math.max(0.0001, volumeRef.current));
    if (graph) {
      const now = graph.ctx.currentTime;
      graph.gain.gain.cancelScheduledValues(now);
      graph.gain.gain.setValueAtTime(Math.max(0.0001, graph.gain.gain.value), now);
      graph.gain.gain.linearRampToValueAtTime(target, now + Math.max(0.06, fadeMs / 1000));
    } else if (audio) {
      audio.volume = target;
    }
  }, []);

  const applyVolume = useCallback((value: number) => {
    const graph = graphRef.current;
    const audio = audioRef.current;
    if (graph) {
      const now = graph.ctx.currentTime;
      graph.gain.gain.cancelScheduledValues(now);
      graph.gain.gain.setTargetAtTime(Math.max(0.0001, value), now, 0.025);
    } else if (audio) {
      audio.volume = Math.min(1, Math.max(0, value));
    }
  }, []);

  const advance = useCallback(
    (direction: 1 | -1, auto = false) => {
      const state = useMusicStore.getState();
      if (state.tracks.length === 0) return;
      const audio = audioRef.current;
      if (auto && state.mode === 'one') {
        primeAudio();
        if (audio) {
          audio.currentTime = 0;
          void audio.play().catch(() => state.setPlaying(false));
        }
        return;
      }
      const nextId = nextTrackId(state.tracks, state.currentId, state.mode, direction);
      if (!nextId) return;
      if (nextId === state.currentId) {
        primeAudio();
        if (audio) {
          audio.currentTime = 0;
          setProgress(0);
          progressRef.current = 0;
          void audio.play().catch(() => state.setPlaying(false));
        }
        return;
      }
      primeAudio();
      state.setCurrent(nextId);
      state.setPlaying(true);
    },
    [primeAudio],
  );

  const toggle = useCallback(() => {
    const state = useMusicStore.getState();
    if (state.tracks.length === 0) return;
    const exists = Boolean(state.currentId && state.tracks.some((track) => track.id === state.currentId));
    if (!exists) {
      primeAudio();
      state.setCurrent(state.tracks[0].id);
      state.setPlaying(true);
      return;
    }
    if (state.playing) {
      state.setPlaying(false);
      return;
    }
    const audio = audioRef.current;
    if (
      audio &&
      Number.isFinite(audio.duration) &&
      audio.duration > 0 &&
      audio.currentTime >= audio.duration - 0.05
    ) {
      audio.currentTime = 0;
      setProgress(0);
      progressRef.current = 0;
    }
    primeAudio();
    state.setPlaying(true);
  }, [primeAudio]);

  /** 曲库变动时修正当前曲目；清空或卸载时停掉音乐状态 */
  useEffect(() => {
    if (tracks.length === 0) {
      setPlaying(false);
      return;
    }
    if (!tracks.some((track) => track.id === currentId)) {
      setCurrent(tracks[0].id);
    }
  }, [tracks, currentId, setCurrent, setPlaying]);

  /** 全局空格 / 快捷键事件：只切换播放状态，不在这里处理焦点 */
  useEffect(() => {
    const onToggle = (event: Event) => {
      if (listOpen) return;
      const custom = event as CustomEvent;
      if (custom.defaultPrevented) return;
      toggle();
    };
    window.addEventListener('lg:music-toggle', onToggle);
    return () => window.removeEventListener('lg:music-toggle', onToggle);
  }, [listOpen, toggle]);

  useEffect(() => {
    if (!listOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setListOpen(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [listOpen]);

  /** 换曲：先保留正在播放的旧曲作为淡出声道，新曲加载好后交叉淡化 */
  useEffect(() => {
    let alive = true;
    let createdUrl = '';
    const audio = audioRef.current;
    const previousId = loadedTrackIdRef.current;
    loadedTrackIdRef.current = currentId ?? null;
    // 新曲真正开始播放前先上锁，避免旧音频尾部的 timeupdate 再次触发跨曲
    autoCrossfadeArmedRef.current = false;
    setProgress(0);
    progressRef.current = 0;

    const meta = useMusicStore.getState().tracks.find((track) => track.id === currentId);
    const nextDuration = meta?.duration ?? 0;
    setDuration(nextDuration);
    durationRef.current = nextDuration;

    let snapshot: OldPlaybackSnapshot | null = null;
    if (previousId && previousId !== currentId && audio && urlRef.current && !audio.paused && !audio.ended) {
      const liveDuration =
        Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : durationRef.current;
      snapshot = {
        url: urlRef.current,
        time: Number.isFinite(audio.currentTime) ? audio.currentTime : progressRef.current,
        duration: liveDuration,
      };
    }
    pendingOldRef.current = snapshot;

    if (!currentId) {
      urlRef.current = '';
      setUrl('');
      stopOldDecks();
      return () => {
        alive = false;
      };
    }

    void (async () => {
      const blob = await loadTrackBlob(currentId).catch(() => null);
      if (!alive) return;
      if (!blob) {
        useMusicStore.getState().setPlaying(false);
        pushToast({
          title: '这首歌读取失败',
          detail: '文件可能已被浏览器清理，重新导入即可',
          tone: 'error',
        });
        return;
      }
      createdUrl = URL.createObjectURL(blob);
      const live = audioRef.current;
      const old = pendingOldRef.current;
      pendingOldRef.current = null;
      let fadeMs = 240;
      if (old) {
        if (live && !live.paused) old.time = live.currentTime;
        fadeMs = Math.round(crossfadeDurationSec(old.duration) * 1000);
        if (live && !live.paused) live.pause();
        startOldDeck(old, fadeMs);
      }
      pendingFadeMsRef.current = fadeMs;
      urlRef.current = createdUrl;
      setUrl(createdUrl);
    })();

    return () => {
      alive = false;
      if (createdUrl) {
        const retired = createdUrl;
        window.setTimeout(() => URL.revokeObjectURL(retired), (CROSSFADE_MAX_SEC + 2.5) * 1000);
      }
    };
  }, [currentId, pushToast, startOldDeck, stopOldDecks]);

  /** 视频封面单独加载：换封面不应重新加载音频或触发一次假跨曲 */
  useEffect(() => {
    let alive = true;
    let coverUrl = '';
    setVideoUrl('');
    if (!currentId || !current?.videoCover) return () => undefined;
    void (async () => {
      const video =
        (await loadCoverVideo(currentId).catch(() => null)) ??
        (await loadTrackBlob(currentId).catch(() => null));
      if (!alive || !video) return;
      coverUrl = URL.createObjectURL(video);
      setVideoUrl(coverUrl);
    })();
    return () => {
      alive = false;
      if (coverUrl) URL.revokeObjectURL(coverUrl);
    };
  }, [currentId, current?.videoCover, coverNonce]);

  /** 播放 / 暂停落到主音频元素，进入时淡入，离开时立即静音并停掉旧曲淡出声道 */
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !url) return undefined;
    if (!playing) {
      autoCrossfadeArmedRef.current = false;
      audio.pause();
      stopOldDecks();
      const graph = graphRef.current;
      if (graph) {
        const now = graph.ctx.currentTime;
        graph.gain.gain.cancelScheduledValues(now);
        graph.gain.gain.setValueAtTime(0.0001, now);
      }
      return undefined;
    }

    let cancelled = false;
    const graph = ensureGraph();
    const start = async () => {
      if (graph) {
        try {
          if (graph.ctx.state === 'suspended') await graph.ctx.resume();
        } catch {
          // 浏览器拒绝恢复时仍尝试直接播放，失败会回退到暂停状态
        }
      }
      if (cancelled) return;
      const fadeMs = Math.max(120, pendingFadeMsRef.current || 260);
      pendingFadeMsRef.current = 0;
      preparePrimaryFade();
      try {
        await audio.play();
        if (cancelled) return;
        autoCrossfadeArmedRef.current = true;
        fadeInPrimary(fadeMs);
      } catch {
        if (!cancelled) useMusicStore.getState().setPlaying(false);
      }
    };
    void start();
    return () => {
      cancelled = true;
    };
  }, [playing, url, ensureGraph, fadeInPrimary, preparePrimaryFade, stopOldDecks]);

  /** 音量实时同步到增益节点；未建立 Web Audio 时退回元素音量 */
  useEffect(() => {
    volumeRef.current = volume;
    applyVolume(volume);
  }, [volume, applyVolume]);

  useEffect(
    () => () => {
      const audio = audioRef.current;
      if (audio) audio.pause();
      stopOldDecks();
      useMusicStore.getState().setPlaying(false);
      const graph = graphRef.current;
      graphRef.current = null;
      analyserRef.current = null;
      if (graph) {
        try {
          void graph.ctx.close().catch(() => undefined);
        } catch {
          // ignore
        }
      }
    },
    [stopOldDecks],
  );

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

  const onTimeUpdate = (event: React.SyntheticEvent<HTMLAudioElement>) => {
    const node = event.currentTarget;
    const next = Number.isFinite(node.currentTime) ? node.currentTime : 0;
    progressRef.current = next;
    setProgress(next);
    const state = useMusicStore.getState();
    if (!state.playing) return;
    const total = Number.isFinite(node.duration) && node.duration > 0 ? node.duration : durationRef.current;
    if (
      autoCrossfadeArmedRef.current &&
      shouldAutoCrossfade(total, next, state.mode, state.tracks.length)
    ) {
      autoCrossfadeArmedRef.current = false;
      advance(1, true);
    }
  };

  const stylePicker = (
    <div className="flex items-center gap-[3px] rounded-full border border-white/[0.12] bg-white/[0.06] p-[2px]">
      {(['stage', 'vinyl', 'mini'] as PlayerStyle[]).map((value) => (
        <button
          key={value}
          type="button"
          onClick={() => setStyle(value)}
          aria-pressed={style === value}
          aria-label={`选择${STYLE_LABEL[value]}样式`}
          className={cx(
            'rounded-full px-2 py-[3px] text-[9px] transition-colors duration-300',
            style === value
              ? 'bg-[#E4B863]/[0.24] text-[#F7E7BE] shadow-[inset_0_1px_0_rgba(243,220,168,0.22)]'
              : 'text-[rgb(var(--lg-fg-rgb)/0.5)] hover:text-[rgb(var(--lg-fg-rgb)/0.85)]',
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
      <Equalizer playing={playing} analyserRef={analyserRef} />
      <span
        aria-hidden="true"
        className={cx(
          'h-1.5 w-1.5 shrink-0 rounded-full transition-all duration-500',
          playing ? 'bg-[#E4B863] shadow-[0_0_8px_rgba(228,184,99,0.85)]' : 'bg-white/25',
        )}
      />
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
          className="flex h-5 items-center gap-[3px] rounded-full px-1.5 text-[rgb(var(--lg-fg-rgb)/0.52)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb)/0.9)]"
        >
          <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M2 3.2h8M2 6.6h8M2 10h5" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
            <path d="M11.4 7.4v3.8" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
            <circle cx="10.1" cy="11.2" r="1.3" stroke="currentColor" strokeWidth="1.1" />
          </svg>
          <span className="tnum text-[8px] leading-none">{tracks.length}</span>
        </button>
      </div>
    </div>
  );

  const progressBar = (
    <div className="relative mt-1.5 h-[14px] shrink-0">
      <div className="absolute left-0 right-0 top-[5px] h-[3px] overflow-hidden rounded-full bg-white/[0.14]">
        <div
          className="h-full w-full origin-left rounded-full bg-[linear-gradient(90deg,rgba(243,220,168,0.78),#E4B863)] shadow-[0_0_8px_rgba(228,184,99,0.32)]"
          style={{ transform: `scaleX(${pct / 100})`, transition: 'transform 180ms linear' }}
        />
      </div>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-[2px] h-[9px] w-[9px] -translate-x-1/2 rounded-full bg-[#F3DCA8] shadow-[0_0_0_3px_rgba(228,184,99,0.18)]"
        style={{ left: `${pct}%`, transition: 'left 180ms linear' }}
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
          progressRef.current = value;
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
          onClick={() => advance(-1)}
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
          'grid place-items-center rounded-full border border-[#F3DCA8]/[0.38] bg-[linear-gradient(180deg,rgba(243,220,168,0.28),rgba(228,184,99,0.16))] text-[#F7E7BE] shadow-[0_6px_18px_-10px_rgba(228,184,99,0.7),inset_0_1px_0_rgba(255,255,255,0.22)] transition-colors duration-300 hover:bg-[#E4B863]/[0.3]',
          compact ? 'h-7 w-7' : 'h-[31px] w-[31px]',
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
        onClick={() => advance(1)}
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
        <div className="mt-[2px] flex min-w-0 items-center gap-1.5">
          <span
            className={cx(
              'h-1.5 w-1.5 shrink-0 rounded-full transition-all duration-500',
              playing
                ? 'bg-[#E4B863] shadow-[0_0_8px_rgba(228,184,99,0.85)]'
                : 'bg-white/25',
            )}
            aria-hidden="true"
          />
          <p className="min-w-0 truncate text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.5)]">
            {current
              ? `${current.artist}${current.format ? ` · ${current.format.toUpperCase()}` : ''}`
              : '把歌拖进来，或选择文件'}
          </p>
        </div>
      </motion.div>
    </AnimatePresence>
  );

  const listModal =
    typeof document !== 'undefined' && listOpen
      ? createPortal(
          <AnimatePresence>
            <motion.div
              key="music-playlist-layer"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-[130] flex items-center justify-center p-3 sm:p-5"
            >
              <button
                type="button"
                aria-label="关闭播放列表遮罩"
                onClick={() => setListOpen(false)}
                className="absolute inset-0 h-full w-full cursor-default bg-[#03060d]/[0.62] backdrop-blur-md"
              />
              <motion.div
                initial={{ opacity: 0, y: 18, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.98 }}
                transition={t}
                role="dialog"
                aria-modal="true"
                aria-label="播放列表"
                className="glass lg-panel lg-panel-dark relative z-10 flex max-h-[min(660px,90vh)] w-[min(780px,94vw)] flex-col overflow-hidden rounded-[28px] border border-white/[0.14] shadow-[0_30px_90px_-30px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.12)]"
              >
                <div className="flex shrink-0 items-center gap-2.5 border-b border-white/[0.08] px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-white/90">播放列表</p>
                    <p className="mt-0.5 text-[10px] text-white/40">
                      本地曲库 · 跨曲渐入淡出最长 {CROSSFADE_MAX_SEC} 秒
                    </p>
                  </div>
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
                      'tnum hidden rounded-full border border-white/[0.1] bg-white/[0.05] px-2 py-1 text-[9.5px] sm:inline-flex',
                      tracks.length >= MUSIC_LIMIT
                        ? 'text-[#FFB4A8]'
                        : tracks.length / MUSIC_LIMIT >= 0.85
                          ? 'text-[#F3DCA8]'
                          : 'text-white/45',
                    )}
                  >
                    {tr('music.quota', { used: tracks.length, limit: MUSIC_LIMIT })}
                  </span>
                  {tracks.length / MUSIC_LIMIT >= 0.85 && (
                    <span data-music-quota-warning="true" className="hidden text-[9px] text-[#F3DCA8] lg:inline">
                      {tracks.length >= MUSIC_LIMIT
                        ? tr('music.quotaFull', { used: tracks.length, limit: MUSIC_LIMIT })
                        : tr('music.quotaNear', { used: tracks.length, limit: MUSIC_LIMIT })}
                    </span>
                  )}
                  <div className="ml-auto flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={importing}
                      className="rounded-full border border-[#E4B863]/[0.32] bg-[#E4B863]/[0.12] px-2.5 py-1.5 text-[10px] text-[#F7E7BE] transition-colors duration-300 hover:bg-[#E4B863]/[0.22] disabled:opacity-40"
                    >
                      {importing ? '导入中…' : '添加音乐'}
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
                        'rounded-full border px-2.5 py-1.5 text-[10px] transition-colors duration-300',
                        confirmClear
                          ? 'border-[#FFB4A8]/[0.4] bg-[#FFB4A8]/[0.12] text-[#FFB4A8]'
                          : 'border-white/[0.12] text-white/45 hover:bg-white/[0.1]',
                      )}
                    >
                      {confirmClear ? '再点一次清空' : '清空'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setListOpen(false)}
                      aria-label="关闭播放列表"
                      className="grid h-7 w-7 place-items-center rounded-full text-white/55 transition-colors hover:bg-white/[0.12] hover:text-white"
                    >
                      <svg width="11" height="11" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                        <path d="m2 2 6 6M8 2 2 8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                      </svg>
                    </button>
                  </div>
                </div>

                <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[236px_minmax(0,1fr)]">
                  <aside className="flex shrink-0 flex-col gap-3 border-b border-white/[0.08] p-4 md:border-b-0 md:border-r md:p-5">
                    <div className="flex items-center gap-3 md:flex-col md:items-stretch">
                      <div className="relative h-[78px] w-[78px] shrink-0 md:h-auto md:w-full md:max-w-[176px]">
                        <Cover
                          track={current}
                          videoUrl={videoUrl}
                          playing={false}
                          className="h-full w-full rounded-[20px] md:aspect-square"
                        />
                        <span
                          aria-hidden="true"
                          className={cx(
                            'absolute bottom-2 left-2 rounded-full border border-white/[0.14] bg-black/45 px-2 py-[2px] text-[8px] tracking-[0.08em] text-white/75 backdrop-blur-md',
                          )}
                        >
                          {playing ? '播放中' : '已暂停'}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1 md:mt-0.5">
                        <p className="truncate text-[13px] font-medium text-white/90" title={current?.title}>
                          {current?.title ?? '还没有音乐'}
                        </p>
                        <p className="mt-1 truncate text-[10px] text-white/45">
                          {current
                            ? `${current.artist}${current.format ? ` · ${current.format.toUpperCase()}` : ''}`
                            : '把音乐或视频拖进卡片'}
                        </p>
                        <p className="mt-1 text-[9.5px] tabular-nums text-white/35">
                          {mmss(progress)} / {mmss(duration)} · 第 {listIndex + 1} / {tracks.length} 首
                        </p>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-2.5">
                      <p className="mb-1.5 text-[9px] uppercase tracking-[0.14em] text-white/35">播放器样式</p>
                      {stylePicker}
                      <div className="mt-2.5 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={cycleMode}
                          aria-label={`播放模式：${MODE_LABEL[mode]}，点击切换`}
                          title={`${MODE_LABEL[mode]}（点击切换）`}
                          className="flex min-w-0 items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.06] px-2.5 py-1 text-[9.5px] text-white/70 transition-colors duration-300 hover:border-[#E4B863]/[0.4] hover:text-[#F3DCA8]"
                        >
                          <ModeIcon mode={mode} />
                          <span className="truncate">{MODE_LABEL[mode]}</span>
                        </button>
                      </div>
                      <div className="mt-2.5 flex items-center gap-2">
                        <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0 text-white/40">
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
                          className="h-1 min-w-0 flex-1 cursor-pointer accent-[#E4B863]"
                        />
                        <span className="w-7 shrink-0 text-right text-[9px] tabular-nums text-white/35">
                          {Math.round(volume * 100)}%
                        </span>
                      </div>
                    </div>
                    <div className="mt-auto hidden items-center gap-2 md:flex">
                      {transport()}
                      <span className="ml-auto max-w-[62px] text-right text-[8.5px] leading-tight text-white/30">
                        空格暂停 / 播放
                      </span>
                    </div>
                  </aside>

                  <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                    <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2 sm:px-3">
                      <ul className="m-0 list-none space-y-[2px] p-0">
                        {tracks.map((track, index) => (
                          <li key={track.id}>
                            <div
                              data-current-track={track.id === currentId ? 'true' : 'false'}
                              className={cx(
                                'group flex items-center gap-2 rounded-xl px-2 py-[6px] transition-colors duration-200',
                                track.id === currentId ? 'bg-[#E4B863]/[0.14]' : 'hover:bg-white/[0.07]',
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  if (track.id === currentId) {
                                    toggle();
                                  } else {
                                    primeAudio();
                                    setCurrent(track.id);
                                    setPlaying(true);
                                  }
                                }}
                                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                                aria-label={`播放 ${track.title}`}
                              >
                                <span className="w-[15px] shrink-0 text-right text-[8.5px] tabular-nums text-white/35">
                                  {track.id === currentId && playing ? '▶' : index + 1}
                                </span>
                                <span className="h-8 w-8 shrink-0 overflow-hidden rounded-[7px] border border-white/[0.12] bg-white/[0.06]">
                                  {track.cover ? (
                                    <img src={track.cover} alt="" className="h-full w-full object-cover" />
                                  ) : (
                                    <span className="grid h-full w-full place-items-center text-[10px] text-white/35">♪</span>
                                  )}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-[11px] font-medium text-white">{track.title}</span>
                                  <span className="block truncate text-[9px] text-white/[0.45]">{track.artist}</span>
                                </span>
                                <span className="shrink-0 text-[9px] tabular-nums text-white/[0.38]">{mmss(track.duration)}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => pickCover(track.id)}
                                title="换封面（图片或视频）"
                                aria-label={`为 ${track.title} 设置封面`}
                                className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-white/35 opacity-0 transition-opacity duration-200 hover:bg-white/[0.1] hover:text-white/80 focus:opacity-100 group-hover:opacity-100"
                              >
                                <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                                  <rect x="1.2" y="2" width="9.6" height="8" rx="2" stroke="currentColor" strokeWidth="1.1" />
                                  <circle cx="4" cy="4.7" r="0.9" fill="currentColor" />
                                  <path d="m2.4 8.8 2.4-2.4 1.8 1.7 1.4-1.2 2.2 1.9" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
                                </svg>
                              </button>
                              <button
                                type="button"
                                onClick={() => void removeTrack(track.id)}
                                aria-label={`从列表移除 ${track.title}`}
                                className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-white/30 opacity-0 transition-opacity duration-200 hover:bg-white/[0.1] hover:text-[#FFB4A8] focus:opacity-100 group-hover:opacity-100"
                              >
                                <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                                  <path d="m2 2 6 6M8 2 2 8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                                </svg>
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <p className="shrink-0 border-t border-white/[0.06] px-4 py-2.5 text-[9px] leading-relaxed text-white/30">
                      本地文件只存在这台电脑的浏览器里；视频文件会以画面作封面、声音照常播放。切歌时会按等功率曲线把上一首淡出、下一首淡入。
                    </p>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          </AnimatePresence>,
          document.body,
        )
      : null;

  return (
    <>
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
        data-music-style={style}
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
              <div className="grid h-11 w-11 place-items-center rounded-2xl border border-white/[0.14] bg-[linear-gradient(150deg,rgba(228,184,99,0.16),rgba(255,255,255,0.04))] text-[rgb(var(--lg-fg-rgb)/0.5)] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M9 18V6.8l9-1.8v10.2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx="6.6" cy="18" r="2.3" stroke="currentColor" strokeWidth="1.3" />
                  <circle cx="15.6" cy="15.2" r="2.3" stroke="currentColor" strokeWidth="1.3" />
                </svg>
              </div>
              <p className="text-[11px] text-[rgb(var(--lg-fg-rgb)/0.62)]">把音乐或视频拖进来</p>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="rounded-full border border-[#E4B863]/[0.35] bg-[#E4B863]/[0.14] px-3.5 py-1.5 text-[10.5px] text-[#F7E7BE] shadow-[0_6px_18px_-12px_rgba(228,184,99,0.8)] transition-colors duration-300 hover:bg-[#E4B863]/[0.24]"
              >
                选择本地文件
              </button>
              <p className="text-[8.5px] text-[rgb(var(--lg-fg-rgb)/0.34)]">MP3 / FLAC / WAV / M4A / OGG / OPUS / 视频</p>
            </div>
          </div>
        ) : style === 'mini' ? (
          <div className="flex h-full min-h-0 flex-col justify-center">
            <div className="relative overflow-hidden rounded-[18px] border border-white/[0.09] bg-[linear-gradient(135deg,rgba(255,255,255,0.075),rgba(255,255,255,0.02))] p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggle}
                  aria-label={playing ? '暂停' : '播放'}
                  className="group relative shrink-0 overflow-hidden rounded-[12px]"
                >
                  <Cover track={current} videoUrl={videoUrl} playing={playing} className="h-10 w-10 rounded-[12px]" />
                  <span
                    aria-hidden="true"
                    className={cx(
                      'absolute inset-0 grid place-items-center bg-black/30 text-white/90 transition-opacity duration-300',
                      playing ? 'opacity-0 group-hover:opacity-100' : 'opacity-100',
                    )}
                  >
                    {playing ? (
                      <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                        <rect x="2.6" y="2.2" width="2.4" height="7.6" rx="1" fill="currentColor" />
                        <rect x="7" y="2.2" width="2.4" height="7.6" rx="1" fill="currentColor" />
                      </svg>
                    ) : (
                      <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                        <path d="M3.4 2.3 9.6 6l-6.2 3.7V2.3Z" fill="currentColor" />
                      </svg>
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setListOpen(true)}
                  className="min-w-0 flex-1 text-left"
                  aria-label={`打开播放列表，共 ${tracks.length} 首`}
                >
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
              {progressBar}
            </div>
          </div>
        ) : style === 'vinyl' ? (
          <div className="flex h-full min-h-0 flex-col">
            {header}
            <div className="mt-1.5 flex min-h-0 flex-1 items-center gap-3">
              <div className="relative shrink-0" style={{ height: 'min(100%, 132px)', aspectRatio: '1' }}>
                <div className="lg-music-disc relative aspect-square w-full rounded-full border border-white/[0.18] bg-[radial-gradient(circle_at_30%_25%,rgba(243,220,168,0.24),rgba(7,11,21,0.92))] p-[8%] shadow-[0_16px_34px_-16px_rgba(3,7,18,0.9),inset_0_1px_0_rgba(255,255,255,0.14)]">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-[3%] rounded-full opacity-65"
                    style={{
                      background:
                        'repeating-radial-gradient(circle, rgba(255,255,255,0.10) 0 1px, transparent 1px 4px)',
                    }}
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-full bg-[conic-gradient(from_210deg,transparent_0deg,rgba(255,255,255,0.16)_38deg,transparent_82deg,transparent_230deg,rgba(243,220,168,0.12)_282deg,transparent_320deg)]"
                  />
                  <Cover track={current} videoUrl={videoUrl} playing={false} spin className="relative h-full w-full" />
                  <span
                    className="pointer-events-none absolute left-1/2 top-1/2 grid h-4 w-4 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-white/[0.32] bg-[#0B1322]/[0.82] shadow-[0_0_0_2px_rgba(243,220,168,0.12)]"
                    aria-hidden="true"
                  >
                    <span className="h-1 w-1 rounded-full bg-[#F3DCA8]/70" />
                  </span>
                </div>
                <motion.span
                  aria-hidden="true"
                  className="absolute -right-1.5 -top-2 origin-top-left"
                  animate={{ rotate: playing ? 24 : 3 }}
                  transition={t}
                >
                  <span className="absolute -left-[5px] -top-[3px] h-3 w-3 rounded-full border border-white/[0.28] bg-[#E4B863]/[0.55] shadow-[0_2px_6px_rgba(0,0,0,0.4)]" />
                  <span className="block h-[30px] w-[2px] rounded-full bg-[linear-gradient(180deg,rgba(243,220,168,0.92),rgba(243,220,168,0.26))]" />
                  <span className="absolute -left-[3px] top-[27px] h-[7px] w-[8px] rounded-[2px] bg-[#E4B863]/[0.88] shadow-[0_0_8px_rgba(228,184,99,0.35)]" />
                </motion.span>
              </div>
              <div className="flex min-w-0 flex-1 flex-col justify-center">
                {titleBlock}
                <p className="mt-[3px] flex items-center gap-1 text-[8.5px] tabular-nums text-[rgb(var(--lg-fg-rgb)/0.38)]">
                  <span>{mmss(progress)} / {mmss(duration)}</span>
                  <span className="text-[rgb(var(--lg-fg-rgb)/0.22)]">·</span>
                  <span>{statusText}</span>
                </p>
                {progressBar}
                <div className="mt-0.5 flex items-center justify-between">
                  {transport()}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex h-full min-h-0 flex-col">
            {header}
            <div className="relative mt-1.5 flex min-h-0 flex-1 items-center gap-3">
              {current?.cover && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-1 rounded-2xl opacity-25 blur-2xl"
                  style={{
                    backgroundImage: `url("${current.cover}")`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }}
                />
              )}
              <button
                type="button"
                onClick={toggle}
                aria-label={playing ? '暂停' : '播放'}
                className="relative h-full max-h-[132px] shrink-0 overflow-hidden rounded-[18px] transition-transform duration-300 hover:scale-[1.015] active:scale-[0.985]"
                style={{ height: 'min(100%, 132px)', aspectRatio: '1' }}
              >
                <Cover track={current} videoUrl={videoUrl} playing={playing} className="h-full w-full" />
                <span
                  aria-hidden="true"
                  className={cx(
                    'absolute bottom-1.5 left-1.5 rounded-full border border-white/[0.14] bg-black/40 px-1.5 py-[1px] text-[7.5px] uppercase tracking-[0.1em] text-white/70 backdrop-blur-md transition-opacity duration-300',
                    playing ? 'opacity-0' : 'opacity-100',
                  )}
                >
                  {current?.format || 'audio'}
                </span>
              </button>
              <div className="relative flex min-w-0 flex-1 flex-col justify-center">
                {titleBlock}
                <p className="mt-[3px] flex items-center gap-1 text-[8.5px] tabular-nums text-[rgb(var(--lg-fg-rgb)/0.38)]">
                  <span>{mmss(progress)} / {mmss(duration)}</span>
                  <span className="text-[rgb(var(--lg-fg-rgb)/0.22)]">·</span>
                  <span>第 {listIndex + 1} / {tracks.length} 首</span>
                </p>
                {progressBar}
                <div className="mt-0.5 flex items-center justify-between">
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
          onTimeUpdate={onTimeUpdate}
          onLoadedMetadata={(event) => {
            const audio = event.currentTarget;
            const value = audio.duration;
            if (Number.isFinite(value) && value > 0) {
              durationRef.current = value;
              setDuration(value);
              const state = useMusicStore.getState();
              const track = state.tracks.find((item) => item.id === state.currentId);
              if (track && Math.abs((track.duration || 0) - value) > 1) {
                updateTrack(track.id, { duration: Math.round(value) });
              }
            }
          }}
          onEnded={() => advance(1, true)}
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
      </GlassCard>
      {listModal}
    </>
  );
}
