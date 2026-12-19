import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { dayKey, useAppStore } from '../store/useAppStore';
import { useDeskStore, type ReminderItem } from '../store/useDeskStore';
import { useMotionOK } from '../hooks/useMotion';
import { isCnWorkday } from '../lib/cnHolidays';
import { useT } from '../i18n/useT';

interface Moment {
  id: string;
  label: string;
  time: string;
  /** 入队时就把色调定下来，别等到渲染时再按 id 前缀反查（id 前缀会撞） */
  tone: NonNullable<ReminderItem['tone']>;
}

const TONE: Record<NonNullable<ReminderItem['tone']>, { rgb: string; soft: string }> = {
  gold: { rgb: '243,220,168', soft: '228,184,99' },
  mint: { rgb: '168,216,185', soft: '143,199,180' },
  rose: { rgb: '232,180,168', soft: '216,154,143' },
  ice: { rgb: '180,205,232', soft: '150,178,214' },
};

const minuteLabel = (time: string): string => time.replace(/^0/, '');

/** 今天该不该响 */
function dueToday(item: ReminderItem, now: Date): boolean {
  // 工作日 = 周一至周五，排除法定假日，并把周末调休补班算进来
  if (item.days === 'workday' && !isCnWorkday(now)) return false;
  if (item.days === 'once') return item.date === dayKey(now.getTime());
  return true;
}

/**
 * 提醒层：每 15 秒对一次表，到点在页面顶部亮一片柔光、浮一行字。
 * 不用系统通知、不弹窗、不挡操作，几秒后自己淡出。
 */
export function ReminderLayer() {
  const reminders = useDeskStore((state) => state.reminders);
  const markFired = useDeskStore((state) => state.markReminderFired);
  const [queue, setQueue] = useState<Moment[]>([]);
  const [forceShow, setForceShow] = useState(false);
  const timerRef = useRef<number | null>(null);
  const ok = useMotionOK();
  const tr = useT();
  const editMode = useAppStore((state) => state.editMode);
  const settingsOpen = useAppStore((state) => state.settingsOpen);
  const cardSettingsOpen = useAppStore((state) => state.cardSettingsOpen);
  const compact = editMode || settingsOpen || cardSettingsOpen;

  useEffect(() => {
    const check = () => {
      const now = new Date();
      const day = dayKey(now.getTime());
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const stamp = `${hh}:${mm}`;
      reminders.forEach((item) => {
        if (!item.enabled || item.time !== stamp) return;
        if (item.lastFired === day) return;
        if (!dueToday(item, now)) return;
        markFired(item.id, day);
        setQueue((current) => [
          ...current,
          { id: `${item.id}-${day}-${stamp}`, label: item.label, time: item.time, tone: item.tone ?? 'gold' },
        ]);
      });
    };
    check();
    timerRef.current = window.setInterval(check, 15_000);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [reminders, markFired]);

  const active = queue[0] ?? null;

  /** 设置里的「预览提醒」：不等到点，直接放一遍完整效果 */
  useEffect(() => {
    const onPreview = () => {
      const now = new Date();
      setQueue((current) => [
        ...current,
        {
          id: `preview-${Date.now()}`,
          label: '起来走两步，顺便喝口水',
          time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
          tone: 'gold',
        },
      ]);
    };
    window.addEventListener('lg:reminder-preview', onPreview);
    return () => window.removeEventListener('lg:reminder-preview', onPreview);
  }, []);

  const dismiss = () => {
    setForceShow(false);
    setQueue((current) => current.slice(1));
  };

  /** 稍后提醒：5 / 15 分钟后重新入队 */
  const snooze = (minutes: number) => {
    if (!active) return;
    const item = active;
    dismiss();
    window.setTimeout(() => {
      setQueue((current) => [...current, { ...item, id: `${item.id}-snooze-${Date.now()}`, time: item.time }]);
    }, minutes * 60_000);
  };

  /** 稍后 5/15 分钟、今天跳过、Esc 都可以关闭；9 秒自动消失不是唯一出口 */
  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => setQueue((current) => current.slice(1)), 9000);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setForceShow(false);
        setQueue((current) => current.slice(1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [active]);

  /** 提醒期间让卡片退后半步，注意力自然落到中间那句话上 */
  useEffect(() => {
    if (!active) return;
    document.body.dataset.reminding = '1';
    return () => {
      delete document.body.dataset.reminding;
    };
  }, [active]);

  const tone = TONE[active?.tone ?? 'gold'] ?? TONE.gold;
  const showCard = Boolean(active) && (!compact || forceShow);

  if (active && compact && !forceShow) {
    return (
      <button
        type="button"
        data-reminder-badge="true"
        aria-label={`${tr('reminder.badge')}：${active.label}`}
        onClick={() => setForceShow(true)}
        className="fixed right-4 top-4 z-[110] flex max-w-[calc(100vw-32px)] items-center gap-2 rounded-full border border-white/[0.18] bg-[#0A111F]/[0.86] px-3 py-1.5 text-[11px] text-white/85 shadow-[0_10px_30px_rgba(3,7,18,0.45)] backdrop-blur-[22px]"
      >
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: `rgb(${tone.soft})` }}
        />
        <span className="shrink-0 tnum text-[10px] text-white/55">{minuteLabel(active.time)}</span>
        <span className="min-w-0 truncate">{active.label}</span>
      </button>
    );
  }

  return (
    <AnimatePresence>
      {showCard && active && (
        <motion.div
          key={active.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.45 }}
          className="pointer-events-none fixed inset-0 z-[110] overflow-hidden"
          role="dialog"
          aria-modal="false"
          aria-label={tr('reminder.aria')}
          data-reminder-layer="true"
        >
          {/* 顶部柔光：只是氛围，不压暗全屏、不拦操作 */}
          <motion.div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-[36vh]"
            animate={{ opacity: [0.4, 0.7, 0.4] }}
            transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
            style={{
              background: `radial-gradient(50% 100% at 50% 0%, rgba(${tone.rgb},0.2) 0%, rgba(${tone.soft},0.08) 42%, transparent 74%)`,
            }}
          />

          <motion.div
            className="absolute inset-0 flex items-center justify-center px-4"
            initial={ok ? { opacity: 0, y: -12, scale: 0.98 } : { opacity: 1 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          >
            <div
              data-reminder-card="true"
              className="glass pointer-events-auto w-[min(420px,calc(100vw-32px))] rounded-[26px] border border-white/[0.16] px-5 py-5 text-center shadow-[0_24px_70px_rgba(2,6,16,0.5)]"
            >
              <p className="tnum text-[11px] tracking-[0.36em]" style={{ color: `rgba(${tone.rgb},0.85)` }}>
                {minuteLabel(active.time)}
              </p>
              <h2
                className="mt-2 break-words text-[20px] font-medium leading-snug tracking-[0.02em] text-white"
                style={{ textShadow: `0 2px 24px rgba(${tone.soft},0.35)` }}
              >
                {active.label}
              </h2>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  data-reminder-dismiss="true"
                  onClick={dismiss}
                  className="rounded-full border border-white/[0.24] bg-white/[0.1] px-3 py-1.5 text-[11px] text-white/90 transition-colors duration-300 hover:bg-white/[0.18]"
                >
                  {tr('reminder.gotIt')}
                </button>
                <button
                  type="button"
                  data-reminder-snooze="5"
                  onClick={() => snooze(5)}
                  className="rounded-full border border-white/[0.16] bg-white/[0.05] px-3 py-1.5 text-[11px] text-white/75 transition-colors duration-300 hover:bg-white/[0.12]"
                >
                  {tr('reminder.snooze5')}
                </button>
                <button
                  type="button"
                  data-reminder-snooze="15"
                  onClick={() => snooze(15)}
                  className="rounded-full border border-white/[0.16] bg-white/[0.05] px-3 py-1.5 text-[11px] text-white/75 transition-colors duration-300 hover:bg-white/[0.12]"
                >
                  {tr('reminder.snooze15')}
                </button>
                <button
                  type="button"
                  data-reminder-skip-today="true"
                  onClick={dismiss}
                  className="rounded-full border border-white/[0.12] px-3 py-1.5 text-[11px] text-white/55 transition-colors duration-300 hover:bg-white/[0.08] hover:text-white/80"
                >
                  {tr('reminder.skipToday')}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}