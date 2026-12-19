import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { dayKey, useAppStore } from '../store/useAppStore';
import { cx } from '../lib/format';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';

const WEEK_LETTER = ['日', '一', '二', '三', '四', '五', '六'];

/** 最近 7 天（含今天），从早到晚 */
function lastSeven(now: Date): string[] {
  return Array.from({ length: 7 }, (_, index) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - index));
    return dayKey(d);
  });
}

/** 连续天数：从今天往前数，今天没打卡就从昨天算起，不让「今天还没到」把记录清零 */
function streakOf(days: string[]): number {
  const set = new Set(days);
  const cursor = new Date();
  if (!set.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let count = 0;
  while (set.has(dayKey(cursor))) {
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

/** 习惯打卡：一行一个习惯，右侧是最近 7 天的点；点一下记今天 */
export function HabitWidget() {
  const habits = useAppStore((state) => state.habits);
  const addHabit = useAppStore((state) => state.addHabit);
  const toggleHabit = useAppStore((state) => state.toggleHabit);
  const removeHabit = useAppStore((state) => state.removeHabit);
  const pushToast = useAppStore((state) => state.pushToast);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const ok = useMotionOK();
  const t = useTransition(spring);

  const now = useMemo(() => new Date(), []);
  const week = useMemo(() => lastSeven(now), [now]);
  const today = dayKey(now);
  const doneToday = habits.filter((habit) => habit.days.includes(today)).length;

  const submit = () => {
    if (!draft.trim()) {
      setAdding(false);
      return;
    }
    if (!addHabit(draft)) {
      pushToast({ title: habits.length >= 6 ? '最多 6 个习惯' : '这个习惯没加上', tone: 'info' });
      return;
    }
    setDraft('');
    setAdding(false);
  };

  return (
    <GlassCard className="relative flex h-full w-full flex-col overflow-hidden p-4">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Habit</p>
        <div className="flex items-center gap-1.5">
          {habits.length > 0 && (
            <span className="tnum text-[9px] text-[rgb(var(--lg-fg-rgb)/0.42)]">
              {doneToday}/{habits.length}
            </span>
          )}
          <button
            type="button"
            onClick={() => setAdding((value) => !value)}
            aria-label="添加习惯"
            className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.55)] transition-colors duration-200 hover:bg-white/[0.14] hover:text-[rgb(var(--lg-fg-rgb))]"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path d="M5 1.4v7.2M1.4 5h7.2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      <div className="relative mt-2 min-h-0 flex-1">
        <AnimatePresence initial={false}>
          {adding && (
            <motion.div
              key="add"
              initial={ok ? { opacity: 0, height: 0, y: -4 } : { opacity: 1 }}
              animate={{ opacity: 1, height: 'auto', y: 0 }}
              exit={ok ? { opacity: 0, height: 0 } : { opacity: 0 }}
              transition={t}
              className="mb-1 overflow-hidden"
            >
              <input
                autoFocus
                value={draft}
                onChange={(event) => setDraft(event.target.value.slice(0, 20))}
                onBlur={submit}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    submit();
                  }
                  if (event.key === 'Escape') {
                    setDraft('');
                    setAdding(false);
                  }
                }}
                placeholder="比如 读书 20 分钟，回车确认"
                aria-label="新习惯名称"
                className="h-6 w-full rounded-lg border border-white/[0.14] bg-white/[0.07] px-2 text-[10.5px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.42)] focus:border-white/[0.32] focus:outline-none"
              />
            </motion.div>
          )}
        </AnimatePresence>

        <ul className="no-scrollbar h-full space-y-[5px] overflow-y-auto">
          <AnimatePresence initial={false}>
            {habits.map((habit) => {
              const checked = habit.days.includes(today);
              const streak = streakOf(habit.days);
              return (
                <motion.li
                  key={habit.id}
                  layout={ok}
                  initial={ok ? { opacity: 0, x: -8 } : { opacity: 1 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={ok ? { opacity: 0, x: 10 } : { opacity: 0 }}
                  transition={t}
                >
                  <div className="group/habit flex items-center gap-1.5 rounded-lg px-1 py-[3px] transition-colors duration-300 hover:bg-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => toggleHabit(habit.id)}
                      aria-pressed={checked}
                      aria-label={`${checked ? '取消' : '完成'}今天的 ${habit.title}`}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      <span
                        className={cx(
                          'grid h-[13px] w-[13px] shrink-0 place-items-center rounded-full border transition-colors duration-300',
                          checked
                            ? 'border-[#E4B863] bg-[#E4B863]/[0.9] text-[#1B2434]'
                            : 'border-white/[0.28] text-transparent',
                        )}
                      >
                        <svg width="7" height="7" viewBox="0 0 8 8" aria-hidden="true">
                          <path d="M1.4 4.2l1.8 1.8 3.4-4" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </span>
                      <span
                        className={cx(
                          'min-w-0 flex-1 truncate text-[10.5px] transition-colors duration-300',
                          checked ? 'text-[rgb(var(--lg-fg-rgb)/0.55)]' : 'text-[rgb(var(--lg-fg-rgb)/0.85)]',
                        )}
                      >
                        {habit.title}
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-[3px]" aria-hidden="true">
                      {week.map((day) => {
                        const hit = habit.days.includes(day);
                        const isToday = day === today;
                        return (
                          <motion.span
                            key={day}
                            className={cx(
                              'h-[5px] w-[5px] rounded-full',
                              hit ? 'bg-[#E4B863]' : isToday ? 'bg-white/[0.3]' : 'bg-white/[0.14]',
                            )}
                            animate={hit ? { scale: [0.7, 1.25, 1] } : { scale: 1 }}
                            transition={ok ? { duration: 0.4, ease: 'easeOut' } : { duration: 0 }}
                            title={`${WEEK_LETTER[new Date(day).getDay()]} ${day}`}
                          />
                        );
                      })}
                    </div>

                    <span className="tnum w-[16px] shrink-0 text-right text-[8.5px] text-[rgb(var(--lg-fg-rgb)/0.4)]">
                      {streak > 0 ? `${streak}d` : '—'}
                    </span>

                    <button
                      type="button"
                      onClick={() => {
                        removeHabit(habit.id);
                        pushToast({ title: `已移除「${habit.title}」`, tone: 'info' });
                      }}
                      aria-label={`删除习惯 ${habit.title}`}
                      className="grid h-4 w-4 shrink-0 place-items-center rounded-full text-[9px] text-[rgb(var(--lg-fg-rgb)/0.28)] opacity-0 transition-opacity duration-200 hover:text-[#F4A3A3] group-hover/habit:opacity-100"
                    >
                      ×
                    </button>
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>

        {habits.length === 0 && !adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="absolute inset-0 flex flex-col items-start justify-center gap-1 rounded-xl border border-dashed border-white/[0.14] px-3 text-left transition-colors duration-300 hover:border-[#E4B863]/[0.45] hover:bg-white/[0.05]"
          >
            <span className="text-[11px] text-[rgb(var(--lg-fg-rgb)/0.68)]">还没有想坚持的事</span>
            <span className="text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.42)]">加一个，每天点一下</span>
          </button>
        )}
      </div>
    </GlassCard>
  );
}