import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useNow } from '../hooks/useEnvironment';
import { cx } from '../lib/format';
import { gentle, useMotionOK, useTransition } from '../hooks/useMotion';
import { describeDay, festivalOf } from '../lib/calendarInfo';
import { useAppStore } from '../store/useAppStore';
import { resolveLocale } from '../i18n';
import { useWidgetInstanceId } from './instance';

const WEEK_MON = ['一', '二', '三', '四', '五', '六', '日'];
const WEEK_SUN = ['日', '一', '二', '三', '四', '五', '六'];
const WEEK_MON_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEK_SUN_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface HoverState {
  key: string;
  day: number;
  /** 视口坐标：浮层挂到 body，避免被卡片裁切，也不会压住正在看的日期 */
  left: number;
  top: number;
}

/**
 * 日历：本月网格 + 前后翻月；点击某天标记选中，今天始终高亮。
 * 鼠标悬停（或键盘聚焦）任意日期，浮出星期、农历、节日与距今天数。
 */
export function CalendarWidget() {
  const now = useNow(30_000);
  const instanceId = useWidgetInstanceId();
  const weekStartPref = useAppStore((state) =>
    instanceId ? (state.cardOptions[instanceId]?.weekStart ?? 'mon') : 'mon',
  );
  const localePref = useAppStore((state) => state.locale);
  const isEnglish = resolveLocale(localePref) === 'en-US';
  // W5-0：英文从 Sunday 起，中文沿用用户设置
  const weekStart = isEnglish ? 'sun' : weekStartPref;
  const weekLabels = isEnglish
    ? weekStart === 'sun' ? WEEK_SUN_EN : WEEK_MON_EN
    : weekStart === 'sun' ? WEEK_SUN : WEEK_MON;
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [direction, setDirection] = useState(1);
  const [hover, setHover] = useState<HoverState | null>(null);
  const ok = useMotionOK();
  const t = useTransition(gentle);

  // useNow 每次返回新 Date，依赖拆成年月两个原始值，不用每 30 秒重算整月农历和节日
  const year = now.getFullYear();
  const month = now.getMonth();
  const base = useMemo(() => new Date(year, month + offset, 1), [year, month, offset]);
  const cells = useMemo(() => {
    const first = new Date(base.getFullYear(), base.getMonth(), 1);
    // 默认周一开头；设置里可切成周日开头
    const lead = weekStart === 'sun' ? first.getDay() : (first.getDay() + 6) % 7;
    const days = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    return [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  }, [base, weekStart]);

  /** 5 周或 6 周：按实际周数平分高度，避免月底留一条空带 */
  const weeks = Math.max(5, Math.ceil(cells.length / 7));

  /** 有节日的日子标一个小点；按月份缓存，翻月才重算 */
  const festivals = useMemo(() => {
    const days = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    const map = new Map<number, string>();
    for (let day = 1; day <= days; day += 1) {
      const name = festivalOf(new Date(base.getFullYear(), base.getMonth(), day));
      if (name) map.set(day, name);
    }
    return map;
  }, [base]);

  const todayKey = `${year}-${month + 1}-${now.getDate()}`;
  const shift = (delta: number) => {
    setDirection(delta);
    setOffset((value) => value + delta);
    setHover(null);
  };

  const showTip = (day: number, element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    const tipW = 142;
    const tipH = 78;
    const gap = 7;
    const center = rect.left + rect.width / 2;
    const left = Math.min(Math.max(8, center - tipW / 2), Math.max(8, window.innerWidth - tipW - 8));
    // 优先浮在格子上方，绝不盖住正在悬停的日期；上面放不下才翻到下面
    const above = rect.top - tipH - gap;
    const below = rect.bottom + gap;
    const top =
      above >= 8
        ? above
        : below + tipH <= window.innerHeight - 8
          ? below
          : Math.max(8, window.innerHeight - tipH - 8);
    setHover({
      key: `${base.getFullYear()}-${base.getMonth() + 1}-${day}`,
      day,
      left,
      top,
    });
  };

  const hovered = hover
    ? describeDay(new Date(base.getFullYear(), base.getMonth(), hover.day), now)
    : null;

  return (
    <GlassCard className="relative flex h-full w-full flex-col overflow-hidden p-4">
      <div className="flex shrink-0 items-center justify-between">
        <p className="tnum text-[12px] font-medium text-[rgb(var(--lg-fg-rgb)/0.88)]">
          {base.getFullYear()} 年 {base.getMonth() + 1} 月
        </p>
        <div className="flex items-center gap-[2px]">
          {(['prev', 'next'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => shift(kind === 'prev' ? -1 : 1)}
              aria-label={kind === 'prev' ? '上个月' : '下个月'}
              className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.5)] transition-colors duration-200 hover:bg-white/[0.14] hover:text-[rgb(var(--lg-fg-rgb))]"
            >
              <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true" style={{ transform: kind === 'prev' ? 'rotate(180deg)' : undefined }}>
                <path d="M2.4 1 5.6 4 2.4 7" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          ))}
          {offset !== 0 && (
            <button
              type="button"
              onClick={() => {
                setDirection(offset > 0 ? -1 : 1);
                setOffset(0);
                setHover(null);
              }}
              className="ml-1 rounded-full px-1.5 py-[1px] text-[9px] text-[#F3DCA8] hover:bg-[#E4B863]/[0.16]"
            >
              回今天
            </button>
          )}
        </div>
      </div>

      <div className="mt-2 grid shrink-0 grid-cols-7 gap-[2px]">
        {weekLabels.map((day) => (
          <span key={day} className="text-center text-[8.5px] text-[rgb(var(--lg-fg-rgb)/0.4)]">
            {day}
          </span>
        ))}
      </div>

      <div
        className="relative mt-1 min-h-0 flex-1"
        onMouseLeave={() => setHover(null)}
      >
        <AnimatePresence initial={false} mode="popLayout">
          <motion.div
            key={`${base.getFullYear()}-${base.getMonth()}`}
            initial={ok ? { opacity: 0, x: direction * 14 } : { opacity: 1 }}
            animate={{ opacity: 1, x: 0 }}
            exit={ok ? { opacity: 0, x: -direction * 12 } : { opacity: 0 }}
            transition={t}
            className="grid h-full grid-cols-7 gap-[2px]"
            style={{ gridTemplateRows: `repeat(${weeks}, minmax(0, 1fr))` }}
          >
            {cells.map((day, index) => {
              if (day === null) return <span key={`lead-${index}`} />;
              const key = `${base.getFullYear()}-${base.getMonth() + 1}-${day}`;
              const isToday = key === todayKey;
              const isPicked = key === picked;
              const festival = festivals.get(day);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPicked(isPicked ? null : key)}
                  onMouseEnter={(event) => showTip(day, event.currentTarget)}
                  onFocus={(event) => showTip(day, event.currentTarget)}
                  onBlur={() => setHover(null)}
                  aria-current={isToday ? 'date' : undefined}
                  aria-pressed={isPicked}
                  aria-label={`${day} 日${festival ? `，${festival}` : ''}`}
                  className={cx(
                    'relative grid h-full w-full place-items-center rounded-[7px] text-[9.5px] tabular-nums transition-[background-color,color,transform] duration-300',
                    isToday
                      ? 'bg-[#E4D5B7] font-semibold text-[#0B1322]'
                      : isPicked
                        ? 'bg-white/[0.16] text-[rgb(var(--lg-fg-rgb))]'
                        : 'text-[rgb(var(--lg-fg-rgb)/0.72)] hover:bg-white/[0.1]',
                  )}
                >
                  {day}
                  {festival && (
                    <span
                      aria-hidden="true"
                      className={cx(
                        'absolute bottom-[2px] h-[2px] w-[2px] rounded-full',
                        isToday ? 'bg-[#0B1322]/45' : 'bg-[#E4B863]/80',
                      )}
                    />
                  )}
                </button>
              );
            })}
          </motion.div>
        </AnimatePresence>

        </div>

      {/* 悬停详情：挂到 body + 视口定位，始终避开正在看的日期，也不会被卡片裁切 */}
      {createPortal(
        <AnimatePresence>
          {hover && hovered && (
            <motion.div
              key={hover.key}
              initial={ok ? { opacity: 0, y: 4, scale: 0.96 } : { opacity: 1 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={ok ? { opacity: 0, scale: 0.96 } : { opacity: 0 }}
              transition={ok ? { type: 'spring', stiffness: 420, damping: 32, mass: 0.6 } : { duration: 0 }}
              className="pointer-events-none fixed z-[120] w-[142px] rounded-xl border border-white/[0.16] px-2.5 py-2 shadow-[0_16px_38px_-16px_rgba(3,7,18,0.85)] backdrop-blur-xl"
              style={{
                left: hover.left,
                top: hover.top,
                background: 'linear-gradient(160deg, rgba(18,26,42,0.94) 0%, rgba(11,17,30,0.9) 100%)',
              }}
              role="tooltip"
            >
              <div className="flex items-baseline justify-between gap-1">
                <span className="tnum text-[10.5px] font-medium text-white/90">{hovered.solar}</span>
                <span className={cx('text-[9px]', hovered.weekend ? 'text-[#F3DCA8]/90' : 'text-white/55')}>
                  {hovered.weekday}
                </span>
              </div>
              {(hovered.lunar || hovered.ganzhi) && (
                <p className="mt-[3px] truncate text-[9px] text-white/55">
                  {hovered.lunar}
                  {hovered.ganzhi ? ` · ${hovered.ganzhi}` : ''}
                </p>
              )}
              <div className="mt-[3px] flex items-center justify-between gap-1">
                {hovered.festival ? (
                  <span className="flex min-w-0 items-center gap-1 text-[9px] text-[#F3DCA8]">
                    <span className="h-[3px] w-[3px] shrink-0 rounded-full bg-[#E4B863]" aria-hidden="true" />
                    <span className="truncate">{hovered.festival}</span>
                  </span>
                ) : (
                  <span className="text-[9px] text-white/35">无节日</span>
                )}
                <span className="shrink-0 text-[8.5px] text-white/45">{hovered.relative}</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </GlassCard>
  );
}