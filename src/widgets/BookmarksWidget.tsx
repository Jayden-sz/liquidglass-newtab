import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { GrantButton } from '../components/GrantButton';
import { useAppStore } from '../store/useAppStore';
import { spring, useTransition } from '../hooks/useMotion';
import { isPermissionGranted } from '../lib/permissions';
import { supports } from '../lib/compat';
import { useT } from '../i18n/useT';

interface Mark {
  id: string;
  title: string;
  url: string;
  folder: string;
}

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

const isWebUrl = (url: unknown): url is string => {
  if (typeof url !== 'string') return false;
  try {
    const protocol = new URL(url).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

/** 书签：读浏览器书签栏与其它书签，点一条就在新标签页打开 */
export function BookmarksWidget() {
  const [items, setItems] = useState<Mark[]>([]);
  const [folder, setFolder] = useState('all');
  const [state, setState] = useState<'loading' | 'ready' | 'empty' | 'denied'>('loading');
  const pushToast = useAppStore((store) => store.pushToast);
  const t = useTransition(spring);
  const tr = useT();
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const load = useCallback(() => {
    // bookmarks 是可选权限：未授权时 chrome.bookmarks 不存在，先查权限再决定是否降级
    void (async () => {
      const granted = (await isPermissionGranted('bookmarks')) && supports.bookmarks();
      if (!aliveRef.current) return;
      if (!granted || !supports.bookmarks()) {
        setState('denied');
        return;
      }
      chrome.bookmarks.getTree((tree) => {
        if (!aliveRef.current) return;
        if (chrome.runtime?.lastError) {
          setState('denied');
          return;
        }
        const out: Mark[] = [];
        const walk = (nodes: chrome.bookmarks.BookmarkTreeNode[], folder: string) => {
          for (const node of nodes) {
            if (out.length >= 24) return;
            if (node.url) {
              if (isWebUrl(node.url)) out.push({ id: node.id, title: node.title || hostOf(node.url), url: node.url, folder });
            } else if (node.children) {
              walk(node.children, folder || node.title || '书签');
            }
          }
        };
        walk(tree, '');
        setItems(out);
        setState(out.length > 0 ? 'ready' : 'empty');
      });
    })();
  }, []);

  useEffect(() => {
    load();
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  const open = (item: Mark) => {
    if (!isWebUrl(item.url)) return;
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      void chrome.tabs.create({ url: item.url });
      return;
    }
    const popup = window.open(item.url, '_blank', 'noopener,noreferrer');
    if (popup) {
      try {
        popup.opener = null;
      } catch {
        // 跨源窗口可能拒绝修改 opener
      }
    }
  };

  /** 文件夹分组：书签栏顶层分组名去重；「全部」保留原顺序 */
  const folders = Array.from(new Set(items.map((item) => item.folder || '书签')));
  const shown = folder === 'all' ? items : items.filter((item) => (item.folder || '书签') === folder);
  const grouped = new Map<string, Mark[]>();
  shown.forEach((item) => {
    const key = item.folder || '书签';
    grouped.set(key, [...(grouped.get(key) ?? []), item]);
  });

  return (
    <GlassCard className="flex h-full w-full flex-col overflow-hidden p-3.5" data-bookmark-group={folder}>
      <div className="flex shrink-0 items-center justify-between">
        <p className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Bookmarks</p>
        <button
          type="button"
          onClick={() => {
            load();
            pushToast({ title: tr('bookmarks.refreshed'), tone: 'info' });
          }}
          aria-label={tr('bookmarks.refresh')}
          className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.45)] transition-colors duration-200 hover:bg-white/[0.12] hover:text-[rgb(var(--lg-fg-rgb))]"
        >
          <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M9.8 5A4 4 0 1 0 9.4 8" stroke="currentColor" strokeWidth="1.2" fill="none" strokeLinecap="round" />
            <path d="M10 2.2v3H7" stroke="currentColor" strokeWidth="1.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      <div className="mt-1.5 min-h-0 flex-1 overflow-y-auto no-scrollbar">
        {state === 'loading' && <div className="space-y-1.5">{[0, 1, 2, 3].map((i) => <div key={i} className="h-7 animate-pulse rounded-lg bg-white/[0.07]" />)}</div>}
        {state === 'ready' && folders.length > 1 && (
          <div className="mb-1 flex flex-wrap gap-1">
            {[{ key: 'all', label: tr('bookmarks.all') }, ...folders.map((name) => ({ key: name, label: name }))].map((entry) => (
              <button
                key={entry.key}
                type="button"
                data-bookmark-folder={entry.key}
                aria-pressed={folder === entry.key}
                onClick={() => setFolder(entry.key)}
                className={
                  folder === entry.key
                    ? 'rounded-full bg-[#E4B863]/[0.24] px-2 py-[1px] text-[9px] text-[#F3DCA8]'
                    : 'rounded-full bg-white/[0.07] px-2 py-[1px] text-[9px] text-[rgb(var(--lg-fg-rgb)/0.55)] hover:bg-white/[0.14]'
                }
              >
                {entry.label}
              </button>
            ))}
          </div>
        )}
        {state === 'empty' && (
          <p className="px-0.5 py-3 text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.55)]">{tr('bookmarks.empty')}</p>
        )}
        {state === 'denied' && (
          <div className="px-0.5 py-1.5" data-permission-degraded="bookmarks">
            <p className="text-[11px] font-medium text-[rgb(var(--lg-fg-rgb)/0.78)]">{tr('gate.bookmarks.title')}</p>
            <p className="mt-1 text-[10px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.5)]">{tr('gate.bookmarks.body')}</p>
            <div className="mt-2">
              <GrantButton
                permission="bookmarks"
                compact
                onGranted={() => {
                  setState('loading');
                  load();
                }}
              />
            </div>
          </div>
        )}
        {state === 'ready' && (
          <div className="space-y-1">
            {[...grouped.entries()].slice(0, folder === 'all' ? 3 : 1).map(([name, list]) => (
              <div key={name}>
                {folder === 'all' && folders.length > 1 && (
                  <p className="px-1 pb-[1px] text-[8.5px] uppercase tracking-[0.14em] text-[rgb(var(--lg-fg-rgb)/0.38)]">
                    {name} · {tr('bookmarks.folderCount', { count: list.length })}
                  </p>
                )}
                <ul className="space-y-[1px]">
                  {list.slice(0, 14).map((item, index) => (
              <motion.li
                key={item.id}
                initial={{ opacity: 0, x: -5 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ ...t, delay: Math.min(index, 8) * 0.02 }}
              >
                <button
                  type="button"
                  onClick={() => open(item)}
                  title={`${item.title}\n${item.url}`}
                  className="group flex w-full items-center gap-1.5 rounded-lg px-1 py-[3px] text-left transition-colors duration-200 hover:bg-white/[0.08]"
                >
                  <span
                    aria-hidden="true"
                    className="grid h-4 w-4 shrink-0 place-items-center rounded-[5px] bg-white/[0.1] text-[7px] font-semibold uppercase text-[rgb(var(--lg-fg-rgb)/0.7)]"
                  >
                    {(item.title || '?').slice(0, 1)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[10.5px] leading-4 text-[rgb(var(--lg-fg-rgb)/0.82)]">{item.title}</span>
                  <span className="max-w-[38%] shrink-0 truncate text-[8px] text-[rgb(var(--lg-fg-rgb)/0.34)]">{item.folder || hostOf(item.url)}</span>
                </button>
              </motion.li>
            ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </GlassCard>
  );
}