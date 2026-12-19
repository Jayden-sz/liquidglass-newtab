import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useAppStore, NOTE_CHARS, type NoteKind } from '../store/useAppStore';
import { cx } from '../lib/format';
import { useMotionOK, useTransition, spring, snappy } from '../hooks/useMotion';

const timeLabel = (ts: number) => {
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${String(
    d.getHours(),
  ).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/**
 * 便签：两种形态——随手记（纯文字）与任务（可打勾）。
 * 输入框右侧的 + 会先保存当前内容，再开一条新的空白；回车同样保存并继续。
 */
export function NotesWidget() {
  const notes = useAppStore((state) => state.notes);
  const addNote = useAppStore((state) => state.addNote);
  const updateNote = useAppStore((state) => state.updateNote);
  const toggleNote = useAppStore((state) => state.toggleNote);
  const removeNote = useAppStore((state) => state.removeNote);
  const pushToast = useAppStore((state) => state.pushToast);
  const [draft, setDraft] = useState('');
  const [kind, setKind] = useState<NoteKind>('note');
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const detailRef = useRef<HTMLTextAreaElement>(null);
  const ok = useMotionOK();
  const t = useTransition(spring);
  const quick = useTransition(snappy);

  const open = notes.find((note) => note.id === openId) ?? null;

  /** 保存当前草稿；没有内容就只聚焦，不报错 */
  const save = (announce = true) => {
    const text = draft.trim();
    if (!text) {
      inputRef.current?.focus();
      return false;
    }
    addNote(text, kind);
    setDraft('');
    if (announce) {
      pushToast({
        title: kind === 'task' ? '任务已加入' : '便签已保存',
        detail: text.slice(0, 20),
        tone: 'ok',
      });
    }
    inputRef.current?.focus();
    return true;
  };

  // 苹果式快捷新建：Alt+N 聚焦输入框，卡片内随时可用
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        setOpenId(null);
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    setDetail(open.text);
    requestAnimationFrame(() => detailRef.current?.focus());
  }, [open]);

  return (
    <GlassCard className="h-full w-full overflow-hidden p-4">
      <div className="flex items-center justify-between gap-2 px-1">
        <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Notes</p>
        <div className="flex items-center gap-1">
          {/* 形态切换：左边纯记录，右边可打勾 */}
          <div className="flex items-center gap-[1px] rounded-full border border-white/[0.1] bg-white/[0.05] p-[2px]" role="group" aria-label="便签形态">
            {([
              { id: 'note' as const, label: '记录形态' },
              { id: 'task' as const, label: '任务形态' },
            ]).map((option) => (
              <button
                key={option.id}
                type="button"
                aria-label={option.label}
                aria-pressed={kind === option.id}
                onClick={() => {
                  setKind(option.id);
                  inputRef.current?.focus();
                }}
                className={cx(
                  'relative grid h-[15px] w-[16px] place-items-center rounded-full transition-colors duration-300',
                  kind === option.id ? 'text-[#1B2434]' : 'text-[rgb(var(--lg-fg-rgb)/0.45)] hover:text-[rgb(var(--lg-fg-rgb)/0.8)]',
                )}
              >
                {kind === option.id && (
                  <motion.span
                    layoutId="notes-kind"
                    transition={quick}
                    className="absolute inset-0 rounded-full bg-[#D9DEE8]"
                    aria-hidden="true"
                  />
                )}
                <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true" className="relative">
                  {option.id === 'note' ? (
                    <path d="M2 7.6 2.6 5 6.4 1.2l2.4 2.4L5 7.4 2 7.6Z" stroke="currentColor" strokeWidth="1" fill="none" strokeLinejoin="round" />
                  ) : (
                    <path d="M1.8 5.2 3.9 7.3 8.2 2.2" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  )}
                </svg>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setOpenId(null);
              save(false);
            }}
            aria-label="保存当前内容并新建一条"
            title="保存这一条，再写一条新的"
            className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.55)] transition-colors duration-200 hover:bg-white/[0.14] hover:text-[rgb(var(--lg-fg-rgb))]"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path d="M5 1.4v7.2M1.4 5h7.2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      <div className="relative mt-2 flex items-center">
        <textarea
          ref={inputRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value.slice(0, NOTE_CHARS))}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              save();
            }
          }}
          placeholder={kind === 'task' ? '加一件事，回车保存' : '随手写一句，回车保存'}
          aria-label="新建便签"
          rows={1}
          className="max-h-[64px] w-full resize-none rounded-xl border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-[12px] leading-snug text-[rgb(var(--lg-fg-rgb)/0.92)] placeholder:text-[rgb(var(--lg-fg-rgb)/0.45)] focus:border-white/[0.2] focus:outline-none"
        />
      </div>

      <ul className="no-scrollbar mt-2 space-y-[3px] overflow-y-auto pr-0.5" style={{ maxHeight: 'calc(100% - 92px)' }}>
        <AnimatePresence initial={false}>
          {notes.slice(0, 12).map((note) => (
            <motion.li
              key={note.id}
              layout={ok}
              initial={ok ? { opacity: 0, y: -6 } : false}
              animate={{ opacity: 1, y: 0 }}
              exit={ok ? { opacity: 0, x: 12 } : undefined}
              transition={t}
            >
              <div className="group/note flex w-full items-center gap-1.5 rounded-lg px-1.5 py-[3px] transition-colors duration-200 hover:bg-white/[0.07]">
                {note.kind === 'task' ? (
                  <button
                    type="button"
                    onClick={() => toggleNote(note.id)}
                    aria-label={`${note.done ? '恢复' : '完成'} ${note.text}`}
                    aria-pressed={!!note.done}
                    className={cx(
                      'grid h-[13px] w-[13px] shrink-0 place-items-center rounded-full border transition-colors duration-300',
                      note.done
                        ? 'border-[#E4B863] bg-[#E4B863]/[0.9] text-[#1B2434]'
                        : 'border-white/[0.3] text-transparent hover:border-white/[0.6]',
                    )}
                  >
                    <svg width="7" height="7" viewBox="0 0 8 8" aria-hidden="true">
                      <path d="M1.4 4.2l1.8 1.8 3.4-4" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                ) : (
                  <span aria-hidden="true" className="h-[3px] w-[3px] shrink-0 rounded-full bg-[rgb(var(--lg-fg-rgb)/0.35)]" />
                )}
                <button
                  type="button"
                  onClick={() => setOpenId(note.id)}
                  className="min-w-0 flex-1 text-left"
                  aria-label={`查看便签 ${note.text}`}
                >
                  <span
                    className={cx(
                      'block truncate text-[11.5px] transition-colors duration-300',
                      note.done ? 'text-[rgb(var(--lg-fg-rgb)/0.42)] line-through' : 'text-[rgb(var(--lg-fg-rgb)/0.82)]',
                    )}
                  >
                    {note.text}
                  </span>
                </button>
                <span className="shrink-0 text-[9px] tabular-nums text-[rgb(var(--lg-fg-rgb)/0.35)]">{timeLabel(note.updatedAt)}</span>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
        {notes.length === 0 && <li className="px-2 py-3 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.42)]">还没有便签，写一条试试</li>}
      </ul>

      {/* 二级详情：从卡面内侧滑入，不改动外层布局 */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="detail"
            initial={ok ? { opacity: 0, y: 16 } : { opacity: 1 }}
            animate={{ opacity: 1, y: 0 }}
            exit={ok ? { opacity: 0, y: 12 } : { opacity: 1 }}
            transition={t}
            className="absolute inset-0 z-30 flex flex-col rounded-glass bg-[rgba(10,16,28,0.72)] p-3 backdrop-blur-[26px]"
            role="dialog"
            aria-label="便签详情"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.5)]">
                {open.kind === 'task' ? '任务' : '记录'} · {timeLabel(open.updatedAt)}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    updateNote(open.id, detail);
                    setOpenId(null);
                  }}
                  className="rounded-full bg-[#E4B863]/[0.16] px-2.5 py-1 text-[10.5px] text-[#F3DCA8] hover:bg-[#E4B863]/[0.24]"
                >
                  保存
                </button>
                <button
                  type="button"
                  onClick={() => {
                    removeNote(open.id);
                    setOpenId(null);
                  }}
                  aria-label="删除便签"
                  className="grid h-6 w-6 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.5)] hover:bg-white/[0.12] hover:text-[#F4A3A3]"
                >
                  <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
                    <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
            </div>
            <textarea
              ref={detailRef}
              value={detail}
              onChange={(event) => setDetail(event.target.value.slice(0, NOTE_CHARS))}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  updateNote(open.id, detail);
                  setOpenId(null);
                }
                if (event.key === 'Escape') setOpenId(null);
              }}
              className={cx(
                'mt-2 w-full flex-1 resize-none rounded-xl border border-white/[0.08] bg-white/[0.03] p-2',
                'text-[12px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.9)] focus:border-white/[0.2] focus:outline-none',
              )}
            />
            <button
              type="button"
              onClick={() => setOpenId(null)}
              className="mt-2 self-start text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.5)] hover:text-[rgb(var(--lg-fg-rgb))]"
            >
              ← 返回列表
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </GlassCard>
  );
}