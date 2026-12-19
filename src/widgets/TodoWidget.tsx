import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { TODO_LIMIT, useAppStore } from '../store/useAppStore';
import { cx } from '../lib/format';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';

/** 待办：回车追加，点圆圈划掉，划掉的会沉到列表底部 */
export function TodoWidget() {
  const todo = useAppStore((state) => state.todo);
  const addTodo = useAppStore((state) => state.addTodo);
  const toggleTodo = useAppStore((state) => state.toggleTodo);
  const removeTodo = useAppStore((state) => state.removeTodo);
  const clearDone = useAppStore((state) => state.clearDoneTodo);
  const [draft, setDraft] = useState('');
  const t = useTransition(spring);
  const ok = useMotionOK();

  const ordered = [...todo].sort((a, b) => Number(a.done) - Number(b.done));

  const submit = () => {
    if (!draft.trim()) return;
    if (addTodo(draft)) setDraft('');
  };

  return (
    <GlassCard className="flex h-full w-full flex-col overflow-hidden p-4">
      <div className="flex shrink-0 items-center justify-between">
        <p className="text-[10.5px] font-medium uppercase tracking-[0.22em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Todo</p>
        <div className="flex items-center gap-1.5">
          <span className="tnum text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.4)]">
            {todo.filter((item) => !item.done).length} / {TODO_LIMIT}
          </span>
          {todo.some((item) => item.done) && (
            <button
              type="button"
              onClick={clearDone}
              className="text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.45)] hover:text-[rgb(var(--lg-fg-rgb))]"
            >
              清空已完成
            </button>
          )}
        </div>
      </div>

      <input
        value={draft}
        onChange={(event) => setDraft(event.target.value.slice(0, 120))}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            submit();
          }
        }}
        placeholder="加一件事，回车"
        aria-label="新增待办"
        className="mt-2 w-full shrink-0 rounded-xl border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-[11.5px] text-[rgb(var(--lg-fg-rgb)/0.92)] placeholder:text-[rgb(var(--lg-fg-rgb)/0.45)] focus:border-white/[0.2] focus:outline-none"
      />

      <ul className="mt-2 min-h-0 flex-1 space-y-[1px] overflow-y-auto no-scrollbar">
        <AnimatePresence initial={false}>
          {ordered.slice(0, 20).map((item) => (
            <motion.li
              key={item.id}
              layout={ok}
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={t}
              className="group/todo flex items-center gap-1.5 rounded-lg px-1 py-[3px] hover:bg-white/[0.06]"
            >
              <button
                type="button"
                onClick={() => toggleTodo(item.id)}
                aria-pressed={item.done}
                aria-label={item.done ? `标记「${item.text}」为未完成` : `完成「${item.text}」`}
                className={cx(
                  'grid h-[13px] w-[13px] shrink-0 place-items-center rounded-full border transition-colors duration-300',
                  item.done
                    ? 'border-[#A8D8B9]/[0.7] bg-[#A8D8B9]/[0.28] text-[#D8F0E2]'
                    : 'border-white/[0.28] text-transparent hover:border-white/[0.6]',
                )}
              >
                <svg width="7" height="7" viewBox="0 0 8 8" aria-hidden="true">
                  <path d="M1.4 4.2 3 5.8 6.6 2" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" />
                </svg>
              </button>
              <span
                className={cx(
                  'min-w-0 flex-1 truncate text-[11.5px] leading-tight transition-colors duration-300',
                  item.done ? 'text-[rgb(var(--lg-fg-rgb)/0.38)] line-through' : 'text-[rgb(var(--lg-fg-rgb)/0.86)]',
                )}
              >
                {item.text}
              </span>
              <button
                type="button"
                onClick={() => removeTodo(item.id)}
                aria-label={`删除「${item.text}」`}
                className="grid h-4 w-4 shrink-0 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.35)] opacity-0 transition-opacity duration-200 hover:text-[#F4A3A3] group-hover/todo:opacity-100 focus-visible:opacity-100"
              >
                <svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
        {todo.length === 0 && <li className="px-1 py-3 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.42)]">今天想做点什么？</li>}
      </ul>
    </GlassCard>
  );
}
