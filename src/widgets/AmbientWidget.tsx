import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';
import { cx } from '../lib/format';

type SoundId = 'rain' | 'wind' | 'stream' | 'night';

const SOUNDS: Array<{ id: SoundId; label: string; hint: string }> = [
  { id: 'rain', label: '雨', hint: '细密的雨声' },
  { id: 'wind', label: '风', hint: '远处的风' },
  { id: 'stream', label: '溪', hint: '水流过石头' },
  { id: 'night', label: '夜', hint: '低低的夜声' },
];

/** 用白噪声 + 滤波器合成环境声，不加载任何音频文件 */
function buildGraph(ctx: AudioContext, sound: SoundId, volume: number): { gain: GainNode; source: AudioBufferSourceNode; stop: () => void } {
  const seconds = 4;
  const buffer = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel);
    let last = 0;
    for (let index = 0; index < data.length; index += 1) {
      const white = Math.random() * 2 - 1;
      // 一阶低通，把白噪声压成更柔和的粉噪
      last = (last + 0.02 * white) / 1.02;
      data[index] = last * 3.2;
    }
  }

  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;

  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);

  let tail: AudioNode = source;
  const filters: BiquadFilterNode[] = [];
  const add = (type: BiquadFilterType, frequency: number, q = 0.7) => {
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    tail.connect(filter);
    tail = filter;
    filters.push(filter);
  };

  if (sound === 'rain') {
    add('highpass', 700, 0.5);
    add('lowpass', 7200, 0.6);
  } else if (sound === 'wind') {
    add('lowpass', 460, 0.9);
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = 0.07;
    depth.gain.value = 150;
    lfo.connect(depth).connect(filters[0].frequency);
    lfo.start();
  } else if (sound === 'stream') {
    add('bandpass', 1100, 0.6);
    add('highpass', 600, 0.5);
  } else {
    add('lowpass', 240, 0.8);
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = 0.13;
    depth.gain.value = 0.05;
    lfo.connect(depth).connect(master.gain);
    lfo.start();
  }
  tail.connect(master);
  source.start();

  const level = (volume / 100) * (sound === 'rain' ? 0.2 : sound === 'stream' ? 0.16 : 0.24);
  master.gain.setValueAtTime(0.0001, ctx.currentTime);
  master.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), ctx.currentTime + 1.4);

  return {
    gain: master,
    source,
    stop: () => {
      try {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), ctx.currentTime);
        master.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
        source.stop(ctx.currentTime + 0.6);
      } catch {
        // 已经停过就算了
      }
    },
  };
}

/** 氛围声：四个声景，一个音量，播放时有一圈慢慢呼吸的水波 */
export function AmbientWidget() {
  const [sound, setSound] = useState<SoundId>('rain');
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(45);
  const ctxRef = useRef<AudioContext | null>(null);
  const graphRef = useRef<{ gain: GainNode; source: AudioBufferSourceNode; stop: () => void } | null>(null);
  const ok = useMotionOK();
  const t = useTransition(spring);

  const stop = useCallback(() => {
    graphRef.current?.stop();
    graphRef.current = null;
    setPlaying(false);
  }, []);

  const start = useCallback(
    (target: SoundId) => {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      if (!ctxRef.current) ctxRef.current = new Ctx();
      const ctx = ctxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();
      graphRef.current?.stop();
      graphRef.current = buildGraph(ctx, target, volume);
      setPlaying(true);
    },
    [volume],
  );

  useEffect(() => {
    if (graphRef.current && playing) {
      const level = (volume / 100) * (sound === 'rain' ? 0.2 : sound === 'stream' ? 0.16 : 0.24);
      graphRef.current.gain.gain.setTargetAtTime(Math.max(0.0002, level), ctxRef.current?.currentTime ?? 0, 0.2);
    }
  }, [volume, playing, sound]);

  useEffect(
    () => () => {
      graphRef.current?.stop();
      void ctxRef.current?.close();
      ctxRef.current = null;
    },
    [],
  );

  const toggle = () => {
    if (playing) {
      stop();
      return;
    }
    start(sound);
  };

  return (
    <GlassCard className="flex h-full w-full flex-col overflow-hidden p-3.5">
      <div className="flex shrink-0 items-baseline justify-between">
        <p className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Ambient</p>
        <p className="text-[8px] text-[rgb(var(--lg-fg-rgb)/0.35)]">{playing ? '正在播放' : '安静'}</p>
      </div>

      <div className="mt-1 flex min-h-0 flex-1 items-center gap-3">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? '停止氛围声' : '播放氛围声'}
          aria-pressed={playing}
          className="relative grid h-14 w-14 shrink-0 place-items-center rounded-full border border-white/[0.16] bg-white/[0.07] transition-colors duration-300 hover:bg-white/[0.12]"
        >
          <AnimatePresence>
            {playing &&
              [0, 1].map((index) => (
                <motion.span
                  key={index}
                  className="absolute inset-0 rounded-full border border-[#E4B863]/40"
                  initial={{ scale: 0.9, opacity: 0.5 }}
                  animate={{ scale: 1.55, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 3.4, repeat: Infinity, delay: index * 1.7, ease: 'easeOut' }}
                  aria-hidden="true"
                />
              ))}
          </AnimatePresence>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="relative">
            {playing ? (
              <>
                <rect x="8" y="6" width="3.2" height="12" rx="1.4" fill="rgba(243,220,168,0.95)" />
                <rect x="13" y="6" width="3.2" height="12" rx="1.4" fill="rgba(243,220,168,0.95)" />
              </>
            ) : (
              <path d="M8.4 6.6v10.8L18 12 8.4 6.6Z" fill="rgba(243,220,168,0.95)" />
            )}
          </svg>
        </button>

        <div className="min-w-0 flex-1">
          <div className="grid grid-cols-4 gap-1">
            {SOUNDS.map((item) => (
              <button
                key={item.id}
                type="button"
                title={item.hint}
                aria-pressed={sound === item.id}
                onClick={() => {
                  setSound(item.id);
                  if (playing) start(item.id);
                }}
                className={cx(
                  'relative rounded-full py-[3px] text-[9.5px] transition-colors duration-300',
                  sound === item.id ? 'text-[#1B2434]' : 'text-[rgb(var(--lg-fg-rgb)/0.55)] hover:text-[rgb(var(--lg-fg-rgb)/0.85)]',
                )}
              >
                {sound === item.id && (
                  <motion.span layoutId="lg-ambient-pill" transition={t} className="absolute inset-0 rounded-full bg-[#D9DEE8]" aria-hidden="true" />
                )}
                <span className="relative">{item.label}</span>
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true" className="shrink-0 text-[rgb(var(--lg-fg-rgb)/0.4)]">
              <path d="M1.6 4.4h2L6.4 2v8L3.6 7.6h-2v-3.2Z" fill="currentColor" />
            </svg>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={volume}
              onChange={(event) => setVolume(Number(event.target.value))}
              aria-label="氛围声音量"
              className="min-w-0 flex-1"
            />
            <span className="tnum w-6 shrink-0 text-right text-[8px] text-[rgb(var(--lg-fg-rgb)/0.4)]">{volume}</span>
          </div>
          <p className="mt-1 text-[7.5px] leading-snug text-[rgb(var(--lg-fg-rgb)/0.32)]">
            {ok ? '声音由浏览器实时合成，不占流量。' : '已按系统设置减弱动效。'}
          </p>
        </div>
      </div>
    </GlassCard>
  );
}