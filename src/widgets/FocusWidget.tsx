import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { clampMinutes, useAppStore } from '../store/useAppStore';
import { useFxStore } from '../store/useFxStore';
import { useDeskStore } from '../store/useDeskStore';
import { cx } from '../lib/format';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';
import { useT } from '../i18n/useT';

const R = 23;
const CIRC = 2 * Math.PI * R;
const PRESETS = [25, 40];

/** 秒数单独抽出来做滚动动效：每减 1 秒都会重新挂载一次 */
function Seconds({ value }: { value: string }) {
  const ok = useMotionOK();
  return (
    <span className="relative inline-grid overflow-hidden leading-none" style={{ width: '1.42em', height: '1.12em' }}>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={value}
          initial={ok ? { y: '70%', opacity: 0 } : { opacity: 1 }}
          animate={{ y: '0%', opacity: 1 }}
          exit={ok ? { y: '-70%', opacity: 0 } : { opacity: 0 }}
          transition={ok ? { duration: 0.22, ease: [0.22, 0.61, 0.36, 1] } : { duration: 0 }}
          className="absolute inset-0 grid place-items-center leading-none"
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * 专注计时：25 / 40 分钟预设 + 自定义时长；结束后全屏提醒。
 * 开始、暂停、归位都有独立的动效，秒数逐秒滚动。
 */
export function FocusWidget() {
  const minutes = useAppStore((state) => state.focus.minutes);
  const persisted = useAppStore((state) => state.focus);
  const setFocus = useAppStore((state) => state.setFocus);
  const pushToast = useAppStore((state) => state.pushToast);
  const celebrateFocus = useFxStore((state) => state.celebrateFocus);
  const logFocus = useDeskStore((state) => state.logFocus);
  const total = minutes * 60;
  const [left, setLeft] = useState(() => {
    if (persisted.running && persisted.deadline) {
      return Math.max(0, Math.round((persisted.deadline - Date.now()) / 1000));
    }
    return typeof persisted.left === 'number' ? Math.max(0, Math.min(total, persisted.left)) : total;
  });
  const [running, setRunning] = useState(() => Boolean(persisted.running && persisted.deadline && persisted.deadline > Date.now()));
  const [rounds, setRounds] = useState(() => persisted.rounds ?? 0);
  const [celebrating, setCelebrating] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [customDraft, setCustomDraft] = useState(String(minutes));
  const [resetTick, setResetTick] = useState(0);
  const deadline = useRef<number | null>(persisted.running && persisted.deadline ? persisted.deadline : null);
  const celebrateTimer = useRef(0);
  const ok = useMotionOK();
  const t = useTransition(spring);
  const tr = useT();

  // 卸载时把庆祝状态的定时器清掉，避免对已卸载组件 setState
  useEffect(() => () => window.clearTimeout(celebrateTimer.current), []);

  const finish = useCallback((celebrate = true) => {
    setRunning(false);
    deadline.current = null;
    setLeft(0);
    const nextRounds = celebrate ? rounds + 1 : rounds;
    if (celebrate) {
      setCelebrating(true);
      setRounds(nextRounds);
      celebrateFocus(minutes);
      logFocus();
      window.clearTimeout(celebrateTimer.current);
      celebrateTimer.current = window.setTimeout(() => setCelebrating(false), 9_000);
      try {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctx) {
          const ctx = new Ctx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = 660;
          gain.gain.setValueAtTime(0.0001, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.9);
          osc.connect(gain).connect(ctx.destination);
          // 响完把 AudioContext 关掉，不然每次完成都留一个不释放的音频上下文
          osc.onended = () => {
            try {
              void ctx.close();
            } catch {
              // 已经关过就算了
            }
          };
          osc.start();
          osc.stop(ctx.currentTime + 0.95);
        }
      } catch {
        // 浏览器不让播就不响，界面提示仍然在
      }
    }
    // 持久化完成态：刷新后看到 00:00 与完成轮数，但不再重复庆祝
    setFocus({
      running: false,
      deadline: null,
      left: 0,
      rounds: nextRounds,
      finishedAt: Date.now(),
    });
  }, [celebrateFocus, logFocus, minutes, rounds, setFocus]);

  /** 刷新恢复：运行中的 deadline 已经过期时安静地收尾一次，不弹庆祝 */
  useEffect(() => {
    if (persisted.running && persisted.deadline) {
      if (persisted.deadline <= Date.now() && !persisted.finishedAt) {
        finish(false);
      }
    }
    // 只在挂载时检查一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!running) return;
    if (deadline.current === null) deadline.current = Date.now() + left * 1000;
    const tick = () => {
      const remain = Math.max(0, Math.round(((deadline.current ?? Date.now()) - Date.now()) / 1000));
      setLeft(remain);
      if (remain <= 0) finish();
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
    // left 只在启动时读一次，之后全交给 deadline
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, finish]);

  // 时长设置变了：直接把表盘换成新时长。中途暂停不算「变时长」，剩余时间要留着
  const lastTotal = useRef(total);
  useEffect(() => {
    if (lastTotal.current === total) return;
    lastTotal.current = total;
    setRunning(false);
    deadline.current = null;
    setLeft(total);
    // store 里的 setFocus({minutes}) 已经把 left/deadline/running 一起重置，这里不再重复写一次持久化
  }, [total]);

  const start = () => {
    const remaining = left > 0 ? left : total;
    if (left <= 0) setLeft(total);
    deadline.current = Date.now() + remaining * 1000;
    setRunning(true);
    setFocus({ running: true, deadline: deadline.current, left: remaining, finishedAt: 0 });
  };
  const pause = () => {
    setRunning(false);
    deadline.current = null;
    setFocus({ running: false, deadline: null, left });
  };
  const reset = () => {
    setRunning(false);
    deadline.current = null;
    setLeft(total);
    setFocus({ running: false, deadline: null, left: total, finishedAt: 0 });
    setResetTick((value) => value + 1);
    pushToast({ title: tr('focus.reset'), detail: `${minutes}`, tone: 'info' });
  };

  /** 动作按钮 / 快捷键通过事件控制这张卡；用 ref 避免每次渲染重绑监听 */
  const handlers = useRef({ start, reset });
  handlers.current = { start, reset };
  useEffect(() => {
    const onFocus = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail === 'focus-start') handlers.current.start();
      if (detail === 'focus-reset') handlers.current.reset();
    };
    window.addEventListener('lg:focus', onFocus);
    return () => window.removeEventListener('lg:focus', onFocus);
  }, []);

  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  const progress = total > 0 ? 1 - left / total : 0;
  const started = left < total && left > 0;

  const applyCustom = () => {
    const next = clampMinutes(customDraft);
    setFocus({ minutes: next });
    setCustomDraft(String(next));
    setCustomOpen(false);
  };

  return (
    <>
      <GlassCard
        className="relative flex h-full w-full items-center gap-2 overflow-hidden p-3"
        data-focus-running={running ? 'true' : 'false'}
        data-focus-left={left}
        data-focus-deadline={deadline.current ?? ''}
        data-focus-rounds={rounds}
      >
        <motion.div
          key={resetTick}
          initial={ok ? { scale: 0.9, opacity: 0.6 } : false}
          animate={{ scale: 1, opacity: 1 }}
          transition={t}
          className="relative grid shrink-0 place-items-center"
        >
          <svg width="58" height="58" viewBox="0 0 58 58" aria-hidden="true" className="-rotate-90">
            <circle cx="29" cy="29" r={R} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="2.6" />
            <motion.circle
              cx="29"
              cy="29"
              r={R}
              fill="none"
              stroke={celebrating ? '#A8D8B9' : '#E4B863'}
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeDasharray={CIRC}
              animate={{ strokeDashoffset: CIRC * (1 - progress) }}
              transition={{ duration: 0.28, ease: 'linear' }}
            />
          </svg>
          {/* 运行时的呼吸光：让「正在计时」这件事一眼看出来 */}
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full"
            animate={running ? { opacity: [0.14, 0.32, 0.14], scale: [0.98, 1.05, 0.98] } : { opacity: 0 }}
            transition={running ? { duration: 4.2, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.3 }}
            style={{ background: 'radial-gradient(circle, rgba(228,184,99,0.5) 0%, transparent 68%)' }}
          />
          <span className="tnum absolute flex items-baseline text-[13px] font-medium tracking-tight text-[rgb(var(--lg-fg-rgb))]">
            {mm}:<Seconds value={ss} />
          </span>
        </motion.div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Focus</p>
            <span className="tnum text-[8.5px] text-[rgb(var(--lg-fg-rgb)/0.4)]">{tr('focus.rounds', { count: rounds })}</span>
          </div>

          <div className="mt-[3px] flex items-center gap-[3px]">
            {PRESETS.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={minutes === option}
                onClick={() => {
                  setFocus({ minutes: option });
                  setCustomOpen(false);
                }}
                className={cx(
                  'relative rounded-full px-[5px] py-[1px] text-[9px] transition-colors duration-300',
                  minutes === option ? 'text-[#1B2434]' : 'text-[rgb(var(--lg-fg-rgb)/0.5)] hover:text-[rgb(var(--lg-fg-rgb)/0.8)]',
                )}
              >
                {minutes === option && (
                  <motion.span layoutId="focus-preset" transition={t} className="absolute inset-0 rounded-full bg-[#D9DEE8]" aria-hidden="true" />
                )}
                <span className="relative">{option}</span>
              </button>
            ))}
            <button
              type="button"
              aria-pressed={!PRESETS.includes(minutes) || customOpen}
              onClick={() => {
                setCustomDraft(String(minutes));
                setCustomOpen((value) => !value);
              }}
              className={cx(
                'relative rounded-full px-[5px] py-[1px] text-[9px] transition-colors duration-300',
                !PRESETS.includes(minutes) || customOpen
                  ? 'text-[#1B2434]'
                  : 'text-[rgb(var(--lg-fg-rgb)/0.5)] hover:text-[rgb(var(--lg-fg-rgb)/0.8)]',
              )}
            >
              {(!PRESETS.includes(minutes) || customOpen) && (
                <motion.span layoutId="focus-preset" transition={t} className="absolute inset-0 rounded-full bg-[#D9DEE8]" aria-hidden="true" />
              )}
              <span className="relative">{PRESETS.includes(minutes) ? tr('focus.custom') : `${minutes} 分`}</span>
            </button>
          </div>

          <AnimatePresence initial={false} mode="wait">
            {customOpen ? (
              <motion.div
                key="custom"
                initial={ok ? { opacity: 0, y: -4 } : { opacity: 1 }}
                animate={{ opacity: 1, y: 0 }}
                exit={ok ? { opacity: 0, y: -3 } : { opacity: 0 }}
                transition={t}
                className="mt-[3px] flex items-center gap-1"
              >
                <input
                  value={customDraft}
                  onChange={(event) => setCustomDraft(event.target.value.replace(/[^\d]/g, '').slice(0, 3))}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') applyCustom();
                    if (event.key === 'Escape') setCustomOpen(false);
                  }}
                  aria-label={tr('focus.customLabel')}
                  inputMode="numeric"
                  className="h-5 w-full min-w-0 rounded-md border border-white/[0.14] bg-white/[0.07] px-1.5 text-[9.5px] text-[rgb(var(--lg-fg-rgb))] focus:border-white/[0.3] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={applyCustom}
                  className="shrink-0 rounded-full bg-[#E4B863]/[0.2] px-1.5 py-[1px] text-[9px] text-[#F3DCA8]"
                >
                  {tr('focus.confirm')}
                </button>
              </motion.div>
            ) : (
              <motion.div
                key="buttons"
                initial={ok ? { opacity: 0, y: 4 } : { opacity: 1 }}
                animate={{ opacity: 1, y: 0 }}
                exit={ok ? { opacity: 0, y: 3 } : { opacity: 0 }}
                transition={t}
                className="mt-[3px] flex items-center gap-1"
              >
                <motion.button
                  type="button"
                  onClick={() => (running ? pause() : start())}
                  whileHover={ok ? { y: -1 } : undefined}
                  whileTap={ok ? { scale: 0.93 } : undefined}
                  transition={t}
                  className={cx(
                    'relative overflow-hidden rounded-full px-2 py-[2px] text-[9.5px] transition-colors duration-300',
                    running
                      ? 'bg-white/[0.16] text-[rgb(var(--lg-fg-rgb)/0.9)] hover:bg-white/[0.22]'
                      : 'bg-[#E4B863]/[0.22] text-[#F3DCA8] hover:bg-[#E4B863]/[0.3]',
                  )}
                >
                  <AnimatePresence initial={false} mode="wait">
                    <motion.span
                      key={running ? 'pause' : started ? 'resume' : 'start'}
                      initial={ok ? { opacity: 0, y: 6 } : { opacity: 1 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={ok ? { opacity: 0, y: -6 } : { opacity: 0 }}
                      transition={ok ? { duration: 0.16 } : { duration: 0 }}
                      className="block"
                    >
                      {running ? tr('focus.pause') : started ? tr('focus.resume') : tr('focus.start')}
                    </motion.span>
                  </AnimatePresence>
                </motion.button>
                <motion.button
                  type="button"
                  onClick={reset}
                  whileHover={ok ? { rotate: -18 } : undefined}
                  whileTap={ok ? { rotate: -120, scale: 0.9 } : undefined}
                  transition={t}
                  aria-label={tr('focus.reset')}
                  className="grid h-[18px] w-[18px] place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.55)] transition-colors duration-300 hover:bg-white/[0.12] hover:text-[rgb(var(--lg-fg-rgb))]"
                >
                  <svg width="9" height="9" viewBox="0 0 12 12" aria-hidden="true">
                    <path d="M9.6 4.2A4 4 0 1 0 10 6" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinecap="round" />
                    <path d="M9.8 1.6v2.8H7" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </GlassCard>

      {/* 完成时的全屏光效由 FocusCelebration 统一渲染：这里只负责记一轮、响一声 */}
    </>
  );
}
