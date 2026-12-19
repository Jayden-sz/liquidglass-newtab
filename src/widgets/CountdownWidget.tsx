import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useAppStore } from '../store/useAppStore';
import { describeCountdown, targetLabel } from '../lib/countdown';
import { cx } from '../lib/format';
import { gentle, spring, useMotionOK, useTransition } from '../hooks/useMotion';

/** 本地 datetime-local 的默认值：明天这个时候 */
function defaultTarget(): string {
  const d = new Date(Date.now() + 24 * 3_600_000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
}

/**
 * 倒计时：给一个目标时刻起个名字，卡片只显示最近的那个。
 * 48 小时以内自动切成小时制并用提醒色；平时按天显示。
 */
export function CountdownWidget() {
  const items = useAppStore((state) => state.countdowns);
  const addCountdown = useAppStore((state) => state.addCountdown);
  const removeCountdown = useAppStore((state) => state.removeCountdown);
  const pushToast = useAppStore((state) => state.pushToast);
  const [now, setNow] = useState(() => Date.now());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftAt, setDraftAt] = useState(defaultTarget);
  const [error, setError] = useState('');
  const ok = useMotionOK();
  const t = useTransition(spring);

  const sorted = useMemo(
    () => [...items].sort((a, b) => (a.at === b.at ? a.createdAt - b.createdAt : a.at - b.at)),
    [items],
  );
  const active = sorted.find((item) => item.id === activeId) ?? sorted[0] ?? null;
  const display = active ? describeCountdown(active.at, now, active.createdAt) : null;

  useEffect(() => {
    // 48 小时内按分钟看，超过就慢一点，省点重绘
    const gap = display?.urgent ? 1000 : 15_000;
    const timer = window.setInterval(() => setNow(Date.now()), gap);
    return () => window.clearInterval(timer);
  }, [display?.urgent]);

  // 新增、删除或切换目标后立刻按当前时间重算，别等下一次定时器
  useEffect(() => {
    setNow(Date.now());
  }, [items, activeId]);

  useEffect(() => {
    if (activeId && !items.some((item) => item.id === activeId)) setActiveId(null);
  }, [items, activeId]);

  const submit = () => {
    const at = new Date(draftAt).getTime();
    if (!draftTitle.trim()) {
      setError('先给它起个名字');
      return;
    }
    if (!Number.isFinite(at)) {
      setError('选一个有效的时间');
      return;
    }
    if (!addCountdown(draftTitle, at)) {
      setError(items.length >= 6 ? '最多 6 个目标' : '没保存成功，检查一下时间');
      return;
    }
    setDraftTitle('');
    setDraftAt(defaultTarget());
    setError('');
    setEditing(false);
    pushToast({ title: '已加入倒计时', detail: draftTitle.trim(), tone: 'ok' });
  };

  return (
    <GlassCard className="relative flex h-full w-full flex-col overflow-hidden p-4">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Countdown</p>
        <div className="flex items-center gap-1">
          {sorted.length > 1 && (
            <div className="flex items-center gap-[3px]">
              {sorted.slice(0, 5).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveId(item.id)}
                  aria-label={`查看 ${item.title}`}
                  aria-pressed={active?.id === item.id}
                  className={cx(
                    'h-[5px] rounded-full transition-all duration-300',
                    active?.id === item.id ? 'w-3 bg-[#E4B863]' : 'w-[5px] bg-white/[0.22] hover:bg-white/[0.4]',
                  )}
                />
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setEditing((value) => !value);
              setError('');
            }}
            aria-label="管理倒计时"
            aria-pressed={editing}
            className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.55)] transition-colors duration-200 hover:bg-white/[0.14] hover:text-[rgb(var(--lg-fg-rgb))]"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path d="M5 1.4v7.2M1.4 5h7.2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      <div className="relative mt-2 min-h-0 flex-1">
        <AnimatePresence initial={false} mode="wait">
          {editing ? (
            <motion.div
              key="editor"
              initial={ok ? { opacity: 0, y: -8 } : { opacity: 1 }}
              animate={{ opacity: 1, y: 0 }}
              exit={ok ? { opacity: 0, y: -6 } : { opacity: 0 }}
              transition={t}
              className="absolute inset-0 flex flex-col gap-1.5"
            >
              <input
                value={draftTitle}
                onChange={(event) => {
                  setDraftTitle(event.target.value.slice(0, 32));
                  setError('');
                }}
                placeholder="目标名称，如 期末考试"
                aria-label="倒计时名称"
                className="h-6 w-full rounded-lg border border-white/[0.12] bg-white/[0.07] px-2 text-[10.5px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.45)] focus:border-white/[0.3] focus:outline-none"
              />
              <input
                type="datetime-local"
                value={draftAt}
                onChange={(event) => {
                  setDraftAt(event.target.value);
                  setError('');
                }}
                aria-label="目标时间"
                className="h-6 w-full rounded-lg border border-white/[0.12] bg-white/[0.07] px-1.5 text-[10px] text-[rgb(var(--lg-fg-rgb))] focus:border-white/[0.3] focus:outline-none [color-scheme:dark]"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={submit}
                  className="rounded-full bg-[#E4B863]/[0.2] px-2.5 py-[3px] text-[10px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.3]"
                >
                  加入
                </button>
                {error && <span className="truncate text-[9px] text-[#FFB4A8]">{error}</span>}
              </div>
              {sorted.length > 0 && (
                <ul className="mt-0.5 space-y-[2px] overflow-y-auto no-scrollbar">
                  {sorted.map((item) => (
                    <li key={item.id} className="flex items-center gap-1 text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.6)]">
                      <span className="min-w-0 flex-1 truncate">{item.title}</span>
                      <button
                        type="button"
                        onClick={() => {
                          removeCountdown(item.id);
                          pushToast({ title: `已删除「${item.title}」`, tone: 'info' });
                        }}
                        aria-label={`删除倒计时 ${item.title}`}
                        className="shrink-0 rounded-full px-1.5 text-[9px] text-[rgb(var(--lg-fg-rgb)/0.45)] hover:bg-white/[0.12] hover:text-[#F4A3A3]"
                      >
                        删除
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </motion.div>
          ) : active && display ? (
            <motion.div
              key={active.id}
              initial={ok ? { opacity: 0, y: 10 } : { opacity: 1 }}
              animate={{ opacity: 1, y: 0 }}
              exit={ok ? { opacity: 0, y: -8 } : { opacity: 0 }}
              transition={t}
              className="absolute inset-0 flex flex-col"
            >
              <p className="truncate text-[11.5px] text-[rgb(var(--lg-fg-rgb)/0.78)]" title={active.title}>
                {active.title}
              </p>
              <div className="mt-1 flex items-end gap-1">
                <span
                  className={cx(
                    'tnum font-display text-[34px] font-semibold leading-[0.9] tracking-tight',
                    display.urgent ? 'text-[#F7C08A]' : 'text-[rgb(var(--lg-fg-rgb))]',
                  )}
                >
                  {display.value}
                </span>
                <span className="pb-[3px] text-[11px] text-[rgb(var(--lg-fg-rgb)/0.6)]">{display.unit}</span>
              </div>
              <p className="mt-1 truncate text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.45)]">{display.detail}</p>

              <div className="mt-auto">
                <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/[0.1]">
                  <motion.div
                    className="h-full rounded-full"
                    style={{
                      background: display.urgent
                        ? 'linear-gradient(90deg, #E4B863, #F7C08A)'
                        : 'linear-gradient(90deg, rgba(228,184,99,0.85), rgba(243,220,168,0.55))',
                    }}
                    initial={false}
                    animate={{ width: `${Math.max(2, display.progress * 100)}%` }}
                    transition={ok ? gentle : { duration: 0 }}
                  />
                </div>
                <div className="mt-1 flex items-center justify-between text-[8.5px] text-[rgb(var(--lg-fg-rgb)/0.38)]">
                  <span className="truncate">{targetLabel(active.at)}</span>
                  <span className="tnum shrink-0">{Math.round(display.progress * 100)}%</span>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.button
              key="empty"
              type="button"
              onClick={() => setEditing(true)}
              initial={ok ? { opacity: 0 } : { opacity: 1 }}
              animate={{ opacity: 1 }}
              exit={ok ? { opacity: 0 } : { opacity: 1 }}
              className="absolute inset-0 flex flex-col items-start justify-center gap-1 rounded-xl border border-dashed border-white/[0.14] px-3 text-left transition-colors duration-300 hover:border-[#E4B863]/[0.45] hover:bg-white/[0.05]"
            >
              <span className="text-[11px] text-[rgb(var(--lg-fg-rgb)/0.68)]">还没有目标</span>
              <span className="text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.42)]">点这里设一个日期，卡片会替你数着</span>
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </GlassCard>
  );
}