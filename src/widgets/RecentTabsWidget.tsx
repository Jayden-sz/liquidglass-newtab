import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { GrantButton } from '../components/GrantButton';
import { spring, useTransition } from '../hooks/useMotion';
import { isPermissionGranted } from '../lib/permissions';
import { supports } from '../lib/compat';
import { useT } from '../i18n/useT';

interface TabItem {
  id: number;
  title: string;
  url: string;
  windowId: number;
  active: boolean;
  accessed: number;
}

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

const pretty = (tab: chrome.tabs.Tab, index: number): TabItem => ({
  id: tab.id ?? index,
  title: tab.title || hostOf(tab.url ?? ''),
  url: tab.url ?? '',
  windowId: tab.windowId ?? 0,
  active: Boolean(tab.active),
  accessed: tab.lastAccessed ?? Date.now(),
});

/** 最近标签：和当前窗口里最近访问过的页面一键跳回 */
export function RecentTabsWidget() {
  const [tabs, setTabs] = useState<TabItem[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'empty' | 'denied'>('loading');
  const aliveRef = useRef(true);
  const t = useTransition(spring);
  const tr = useT();

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const load = useCallback(() => {
    // tabs 是可选权限：没有它时 tabs.query 查不到 url/title，先查权限并给出降级提示
    void (async () => {
      const granted = (await isPermissionGranted('tabs')) && supports.tabsQuery();
      if (!aliveRef.current) return;
      if (!granted || !supports.tabsQuery()) {
        setTabs([]);
        setState('denied');
        return;
      }
      chrome.tabs.query({}, (list) => {
        if (!aliveRef.current) return;
        if (chrome.runtime?.lastError) {
          setState('denied');
          return;
        }
        const BLOCKED_TAB_PREFIXES = [
          'about:',
          'chrome://',
          'chrome-extension://',
          'edge://',
          'extension://',
          'devtools://',
          'view-source:',
          'chrome-untrusted://',
          'chrome-search://',
        ];
        const clean = list
          .filter((tab) => {
            const url = (tab.url ?? '').toLowerCase();
            if (!url) return false;
            return !BLOCKED_TAB_PREFIXES.some((prefix) => url.startsWith(prefix));
          })
          .map(pretty)
          .sort((a, b) => b.accessed - a.accessed)
          .slice(0, 10);
        setTabs(clean);
        setState(clean.length > 0 ? 'ready' : 'empty');
      });
    })();
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 15_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const jump = (tab: TabItem) => {
    if (typeof chrome !== 'undefined' && chrome.tabs?.update) {
      chrome.tabs.update(tab.id, { active: true });
      if (chrome.windows?.update) chrome.windows.update(tab.windowId, { focused: true });
      return;
    }
    window.open(tab.url, '_blank', 'noopener,noreferrer');
  };

  return (
    <GlassCard className="flex h-full w-full flex-col overflow-hidden p-3.5">
      <div className="flex shrink-0 items-baseline justify-between">
        <p className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Recent Tabs</p>
        <span className="tnum text-[8.5px] text-[rgb(var(--lg-fg-rgb)/0.35)]">{tr('recent.count', { count: tabs.length })}</span>
      </div>

      <div className="mt-1.5 min-h-0 flex-1 overflow-y-auto no-scrollbar">
        {state === 'loading' && <div className="space-y-1.5">{[0, 1, 2, 3].map((i) => <div key={i} className="h-7 animate-pulse rounded-lg bg-white/[0.07]" />)}</div>}
        {state === 'empty' && (
          <div data-recent-empty="true">
            <p className="px-0.5 py-3 text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.6)]">{tr('recent.empty')}</p>
            <p className="px-0.5 text-[9.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.4)]">{tr('recent.emptyHint')}</p>
          </div>
        )}
        {state === 'denied' && (
          <div className="px-0.5 py-1.5" data-permission-degraded="tabs">
            <p className="text-[11px] font-medium text-[rgb(var(--lg-fg-rgb)/0.78)]">{tr('gate.tabs.title')}</p>
            <p className="mt-1 text-[10px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.5)]">{tr('gate.tabs.body')}</p>
            <div className="mt-2">
              <GrantButton
                permission="tabs"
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
          <ul className="space-y-[1px]">
            {tabs.map((tab, index) => (
              <motion.li
                key={`${tab.id}-${index}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...t, delay: Math.min(index, 8) * 0.02 }}
              >
                <button
                  type="button"
                  onClick={() => jump(tab)}
                  title={`${tab.title}\n${tab.url}`}
                  className="group flex w-full items-center gap-1.5 rounded-lg px-1 py-[4px] text-left transition-colors duration-200 hover:bg-white/[0.08]"
                >
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: tab.active ? '#E4B863' : 'rgba(255,255,255,0.25)' }}
                  />
                  <span className="min-w-0 flex-1 truncate text-[10.5px] leading-4 text-[rgb(var(--lg-fg-rgb)/0.82)]">{tab.title}</span>
                  <span className="max-w-[36%] shrink-0 truncate text-[8px] text-[rgb(var(--lg-fg-rgb)/0.34)]">{hostOf(tab.url)}</span>
                </button>
              </motion.li>
            ))}
          </ul>
        )}
      </div>
    </GlassCard>
  );
}