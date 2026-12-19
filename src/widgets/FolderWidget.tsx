import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useAppStore } from '../store/useAppStore';
import { useDeskStore } from '../store/useDeskStore';
import { extOf, listLocalFolder, openLocalChild, pickLocalFolder, type LocalEntry } from '../lib/localFiles';
import { spring, useTransition } from '../hooks/useMotion';

const sizeLabel = (bytes?: number): string => {
  if (!bytes) return '';
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)}MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${bytes}B`;
};

/** 文件夹：选一个本地目录，直接在卡片里看里面有什么，点文件用浏览器打开 */
export function FolderWidget() {
  const folder = useDeskStore((state) => state.folder);
  const setFolder = useDeskStore((state) => state.setFolder);
  const pushToast = useAppStore((state) => state.pushToast);
  const [items, setItems] = useState<LocalEntry[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const t = useTransition(spring);

  const load = useCallback(async () => {
    if (!folder) {
      setState('idle');
      return;
    }
    setState('loading');
    try {
      const list = await listLocalFolder(folder.key);
      setItems(list);
      setState('ready');
      setMessage(list.length === 0 ? '这个文件夹是空的' : '');
    } catch (error) {
      setState('error');
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }, [folder]);

  useEffect(() => {
    void load();
  }, [load]);

  const choose = async () => {
    try {
      const next = await pickLocalFolder();
      if (!next) return;
      setFolder({ key: next.key, name: next.name });
      pushToast({ title: `已连接「${next.name}」`, detail: '下次打开还会记得', tone: 'ok' });
    } catch (error) {
      pushToast({ title: '选择文件夹失败', detail: error instanceof Error ? error.message : String(error), tone: 'error' });
    }
  };

  const open = async (entry: LocalEntry) => {
    if (!folder) return;
    if (entry.kind === 'dir') {
      pushToast({ title: '子文件夹暂不展开', detail: '把常用目录单独添加到快捷启动更顺手', tone: 'info' });
      return;
    }
    const result = await openLocalChild(folder.key, entry.name);
    if (!result.ok) pushToast({ title: '打不开这个文件', detail: result.message, tone: 'error' });
    else if (result.html) pushToast({ title: 'HTML 已交给浏览器', detail: '相对路径的图片可能加载不到', tone: 'info' });
  };

  return (
    <GlassCard className="flex h-full w-full flex-col overflow-hidden p-3.5">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <p className="truncate text-[9.5px] font-medium uppercase tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.55)]">
          {folder ? folder.name : 'Folder'}
        </p>
        <div className="flex shrink-0 gap-0.5">
          <button
            type="button"
            onClick={() => void load()}
            aria-label="刷新文件夹"
            className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.45)] transition-colors duration-200 hover:bg-white/[0.12] hover:text-[rgb(var(--lg-fg-rgb))]"
          >
            <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M9.8 5A4 4 0 1 0 9.4 8" stroke="currentColor" strokeWidth="1.2" fill="none" strokeLinecap="round" />
              <path d="M10 2.2v3H7" stroke="currentColor" strokeWidth="1.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => void choose()}
            aria-label={folder ? '更换文件夹' : '选择文件夹'}
            className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.45)] transition-colors duration-200 hover:bg-white/[0.12] hover:text-[rgb(var(--lg-fg-rgb))]"
          >
            <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M1.6 3.3h3l1 1.2h4.8v5.1H1.6V3.3Z" stroke="currentColor" strokeWidth="1.1" fill="none" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>

      <div className="mt-1.5 min-h-0 flex-1 overflow-y-auto no-scrollbar">
        {!folder && (
          <button
            type="button"
            onClick={() => void choose()}
            className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/[0.16] px-3 text-center transition-colors duration-300 hover:border-[#E4B863]/[0.45] hover:bg-white/[0.05]"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-[rgb(var(--lg-fg-rgb)/0.5)]">
              <path d="M3 6.5h6l2 2.4h10v10H3v-12.4Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
              <path d="M12 11v5M9.5 13.5h5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
            <span className="text-[10px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.55)]">选一个本地文件夹<br />在这里翻它的内容</span>
          </button>
        )}

        {folder && state === 'loading' && (
          <div className="space-y-1.5">{[0, 1, 2, 3].map((i) => <div key={i} className="h-6 animate-pulse rounded-lg bg-white/[0.07]" />)}</div>
        )}

        {folder && (state === 'error' || message) && state !== 'loading' && (
          <p className="px-0.5 py-2 text-[9.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.45)]">{message}</p>
        )}

        {folder && state === 'ready' && (
          <ul className="space-y-[1px]">
            {items.slice(0, 16).map((entry, index) => (
              <motion.li
                key={`${entry.name}-${index}`}
                initial={{ opacity: 0, x: -4 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ ...t, delay: Math.min(index, 10) * 0.018 }}
              >
                <button
                  type="button"
                  onClick={() => void open(entry)}
                  title={entry.name}
                  className="flex w-full items-center gap-1.5 rounded-lg px-1 py-[3px] text-left transition-colors duration-200 hover:bg-white/[0.08]"
                >
                  <span
                    aria-hidden="true"
                    className="grid h-4 w-4 shrink-0 place-items-center rounded-[4px] bg-white/[0.09] text-[6.5px] uppercase text-[rgb(var(--lg-fg-rgb)/0.6)]"
                  >
                    {entry.kind === 'dir' ? 'DIR' : extOf(entry.name) || '·'}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[10px] leading-4 text-[rgb(var(--lg-fg-rgb)/0.82)]">{entry.name}</span>
                  {entry.size ? <span className="tnum shrink-0 text-[7.5px] text-[rgb(var(--lg-fg-rgb)/0.32)]">{sizeLabel(entry.size)}</span> : null}
                </button>
              </motion.li>
            ))}
          </ul>
        )}
      </div>
    </GlassCard>
  );
}