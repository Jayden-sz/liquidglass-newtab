import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '../store/useAppStore';
import { WIDGETS } from '../widgets/registry';
import { isDuplicateWidget } from '../lib/widgets';
import { coreActions } from '../lib/actions';
import { useT } from '../i18n/useT';
import type { MessageKey } from '../i18n';
import { cx } from '../lib/format';

type Prefix = '/' | '>' | '@' | '#' | '?';
const PREFIXES: Prefix[] = ['/', '>', '@', '#', '?'];

interface PaletteItem {
  id: string;
  kind: 'card' | 'setting' | 'action' | 'bookmark' | 'tab' | 'web';
  label: string;
  subtitle?: string;
  group: string;
  run: () => void | Promise<void>;
}

interface BookmarkLike {
  id: string;
  title: string;
  url?: string;
}

interface TabLike {
  id: string;
  title: string;
  url: string;
}

const SETTINGS_ITEMS: Array<{ id: string; labelKey: MessageKey; group: string }> = [
  { id: 'appearance', labelKey: 'settings.group.appearance', group: 'appearance' },
  { id: 'search', labelKey: 'settings.group.search', group: 'search' },
  { id: 'cards', labelKey: 'settings.group.cards', group: 'cards' },
  { id: 'data', labelKey: 'settings.group.data', group: 'data' },
  { id: 'reminders', labelKey: 'settings.group.reminders', group: 'reminders' },
  { id: 'privacy', labelKey: 'settings.group.privacy', group: 'privacy' },
];

function fuzzyMatch(text: string, query: string): boolean {
  const hay = text.toLowerCase();
  const q = query.toLowerCase();
  if (!q) return true;
  if (hay.includes(q)) return true;
  let index = 0;
  for (const ch of q) {
    index = hay.indexOf(ch, index);
    if (index < 0) return false;
    index += 1;
  }
  return true;
}

function openUrl(url: string) {
  try {
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      void chrome.tabs.create({ url });
      return;
    }
  } catch {
    // 回退到 window.open
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

function isEditable(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName?.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
}

/** W3 C1 命令层：Ctrl/Cmd+K 打开，前缀模式与单键快捷跳转 */
export function CommandPalette() {
  const tr = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [bookmarks, setBookmarks] = useState<BookmarkLike[]>([]);
  const [recentTabs, setRecentTabs] = useState<TabLike[]>([]);
  const [helpOpen, setHelpOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery('');
    setIndex(0);
    setHelpOpen(false);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    void (async () => {
      try {
        if (typeof chrome !== 'undefined' && chrome.bookmarks?.getTree) {
          const tree = await chrome.bookmarks.getTree();
          const out: BookmarkLike[] = [];
          const walk = (nodes: chrome.bookmarks.BookmarkTreeNode[]) => {
            nodes.forEach((node) => {
              if (node.url) out.push({ id: node.id, title: node.title || node.url, url: node.url });
              if (node.children) walk(node.children);
            });
          };
          walk(tree);
          setBookmarks(out.filter((item) => /^https?:\/\//i.test(item.url ?? '')).slice(0, 200));
        }
      } catch {
        setBookmarks([]);
      }
      try {
        if (typeof chrome !== 'undefined' && chrome.tabs?.query) {
          const tabs = await chrome.tabs.query({ currentWindow: true });
          const seen = new Set<string>();
          const out: TabLike[] = [];
          tabs.forEach((tab) => {
            if (!tab.url || !/^https?:\/\//i.test(tab.url) || seen.has(tab.url)) return;
            seen.add(tab.url);
            out.push({ id: String(tab.id ?? tab.url), title: tab.title ?? tab.url, url: tab.url });
          });
          setRecentTabs(out.slice(0, 80));
        }
      } catch {
        setRecentTabs([]);
      }
    })();
    return () => window.clearTimeout(timer);
  }, [open]);

  const close = () => {
    setOpen(false);
    setHelpOpen(false);
    const target = previousFocusRef.current;
    window.setTimeout(() => {
      if (target && document.contains(target)) target.focus();
    }, 30);
  };

  const pushToast = (title: string, tone: 'ok' | 'info' | 'error' = 'error') => {
    useAppStore.getState().pushToast({ title, tone });
  };

  const runSafely = (run: () => void | Promise<void>) => {
    try {
      const result = run();
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch((error: unknown) => {
          pushToast(`${tr('command.actionFailed')}: ${error instanceof Error ? error.message : String(error)}`);
        });
      }
    } catch (error) {
      pushToast(`${tr('command.actionFailed')}: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const openSettingsGroup = (group: string) => {
    const state = useAppStore.getState();
    state.openSettings(true);
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('lg:settings-group', { detail: group }));
    }, 40);
  };

  const prefix: Prefix | null = query.length > 0 && PREFIXES.includes(query[0] as Prefix) ? (query[0] as Prefix) : null;
  const term = prefix ? query.slice(1).trim() : query.trim();

  const items: PaletteItem[] = (() => {
    const state = useAppStore.getState();
    const out: PaletteItem[] = [];
    const makeCards = () =>
      WIDGETS.forEach((meta) => {
        out.push({
          id: `card-${meta.id}`,
          kind: 'card',
          label: meta.label,
          subtitle: meta.id,
          group: tr('command.groupCards'),
          run: () => {
            const pref = state.widgets[meta.id];
            const enabled = pref?.enabled ?? meta.defaultEnabled !== false;
            if (enabled) state.openCardSettings(meta.id);
            else {
              state.toggleWidget(meta.id);
              state.pushToast({ title: tr('library.added', { label: meta.label, page: (state.pages[meta.id] ?? 0) + 1 }), tone: 'ok' });
            }
            close();
          },
        });
      });
    const makeSettings = () => {
      SETTINGS_ITEMS.forEach((item) => {
        out.push({
          id: `setting-${item.id}`,
          kind: 'setting',
          label: tr(item.labelKey),
          subtitle: tr('command.groupSettings'),
          group: tr('command.groupSettings'),
          run: () => {
            openSettingsGroup(item.group);
            close();
          },
        });
      });
    };
    const makeActions = () => {
      coreActions()
        .filter((action) => !action.hiddenInPalette)
        .forEach((action) => {
        out.push({
          id: `action-${action.id}`,
          kind: 'action',
          label: action.label,
          subtitle: action.id,
          group: tr('command.groupActions'),
          run: () => {
            close();
            runSafely(() => action.run());
          },
        });
      });
      out.push({
        id: 'action-tabstash',
        kind: 'action',
        label: tr('tabstash.title'),
        subtitle: 'tabstash.open',
        group: tr('command.groupActions'),
        run: () => {
          close();
          window.dispatchEvent(new CustomEvent('lg:open-tabstash'));
        },
      });
      out.push({
        id: 'action-layout-edit',
        kind: 'action',
        label: tr('action.editLayout'),
        subtitle: 'layout.edit',
        group: tr('command.groupActions'),
        run: () => {
          state.setEditMode(true);
          close();
        },
      });
      };
    const makeLinks = () => {
      bookmarks.forEach((bm) =>
        out.push({
          id: `bm-${bm.id}`,
          kind: 'bookmark',
          label: bm.title,
          subtitle: bm.url,
          group: tr('command.groupBookmarks'),
          run: () => {
            if (bm.url) openUrl(bm.url);
            close();
          },
        }),
      );
      recentTabs.forEach((tab) =>
        out.push({
          id: `tab-${tab.id}`,
          kind: 'tab',
          label: tab.title,
          subtitle: tab.url,
          group: tr('command.groupTabs'),
          run: () => {
            openUrl(tab.url);
            close();
          },
        }),
      );
    };

    if (prefix === '?') return out;
    if (prefix === '>') {
      if (term) makeActions();
    } else if (prefix === '#') makeCards();
    else if (prefix === '@') makeLinks();
    else if (prefix === '/') {
      const url = `https://www.bing.com/search?q=${encodeURIComponent(term)}`;
      if (term) {
        out.push({
          id: 'web-search',
          kind: 'web',
          label: tr('search.directSearch', { query: term }),
          subtitle: 'bing',
          group: tr('command.groupWeb'),
          run: () => {
            openUrl(url);
            close();
          },
        });
      }
    } else {
      makeCards();
      makeSettings();
      makeActions();
      makeLinks();
    }

    if (!term) return out.slice(0, 40);
    return out
      .filter((item) => fuzzyMatch(`${item.label} ${item.subtitle ?? ''} ${item.kind}`, term))
      .sort((a, b) => Number(b.label.toLowerCase().startsWith(term.toLowerCase())) - Number(a.label.toLowerCase().startsWith(term.toLowerCase())))
      .slice(0, 40);
  })();

  useEffect(() => {
    setIndex(0);
  }, [query, open]);

  const currentPageCards = () => {
    const state = useAppStore.getState();
    const onPage: Array<{ id: string; y: number; x: number }> = [];
    WIDGETS.forEach((meta) => {
      const pref = state.widgets[meta.id];
      const enabled = pref?.enabled ?? meta.defaultEnabled !== false;
      if (enabled && Math.floor(state.pages[meta.id] ?? 0) === state.activePage) {
        onPage.push({ id: meta.id, y: pref?.y ?? 0.5, x: pref?.x ?? 0.5 });
      }
    });
    Object.keys(state.widgets).forEach((id) => {
      if (!isDuplicateWidget(id)) return;
      const pref = state.widgets[id];
      if (pref?.enabled && Math.floor(state.pages[id] ?? 0) === state.activePage) {
        onPage.push({ id, y: pref.y ?? 0.5, x: pref.x ?? 0.5 });
      }
    });
    return onPage.sort((a, b) => a.y - b.y || a.x - b.x).slice(0, 9);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (helpOpen) {
          setHelpOpen(false);
          return;
        }
        if (query) {
          if (prefix) setQuery('');
          else setQuery('');
          return;
        }
        close();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !isEditable(event.target)) {
        event.preventDefault();
        useAppStore.getState().undo();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // 输入框聚焦时单键不误触
      if (isEditable(event.target)) return;
      if (event.key === '?') {
        event.preventDefault();
        setHelpOpen((value) => !value);
        return;
      }
      if (event.key.toLowerCase() === 'e') {
        event.preventDefault();
        useAppStore.getState().setEditMode(true);
        close();
        return;
      }
      if (event.key.toLowerCase() === 'g') {
        event.preventDefault();
        const state = useAppStore.getState();
        const maxPage = Math.max(state.activePage, ...Object.keys(state.pages).map((id) => Math.floor(state.pages[id] ?? 0)));
        state.setActivePage(maxPage > 0 ? (state.activePage + 1) % (maxPage + 1) : 0);
        close();
        return;
      }
      if (event.key.toLowerCase() === 'f') {
        event.preventDefault();
        useAppStore.getState().toggleZen();
        close();
        return;
      }
      if (/^[1-9]$/.test(event.key)) {
        event.preventDefault();
        const card = currentPageCards()[Number(event.key) - 1];
        if (card) {
          useAppStore.getState().openCardSettings(card.id);
          close();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, query, prefix, helpOpen, tr]);

  const execute = (item: PaletteItem | undefined) => {
    if (!item) {
      // 前缀模式下没有明确结果时不贸然执行默认动作/搜索，避免误提交
      if (prefix === '/' && term) openUrl(`https://www.bing.com/search?q=${encodeURIComponent(term)}`);
      return;
    }
    runSafely(item.run);
  };

  if (!open) return null;

  const showHelp = helpOpen || prefix === '?';
  const grouped = new Map<string, PaletteItem[]>();
  items.forEach((item) => {
    const arr = grouped.get(item.group) ?? [];
    arr.push(item);
    grouped.set(item.group, arr);
  });
  let flatIndex = -1;

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      data-command-palette="true"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          event.preventDefault();
          rootRef.current?.focus();
        }
      }}
      className="fixed inset-0 z-[90] flex items-start justify-center bg-black/35 px-4 pt-[12vh] focus:outline-none"
    >
      <div className="glass lg-panel flex max-h-[70vh] w-[min(640px,94vw)] flex-col overflow-hidden rounded-3xl border border-white/[0.16] shadow-[0_28px_80px_rgba(2,6,16,0.55)]">
        <div className="flex shrink-0 items-center gap-2 border-b border-white/[0.1] px-4 py-3">
          <span className="rounded-md border border-white/[0.14] bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-[rgb(var(--lg-fg-rgb)/0.6)]">⌘K</span>
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setIndex((value) => (items.length ? (value + 1) % items.length : 0));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setIndex((value) => (items.length ? (value - 1 + items.length) % items.length : 0));
              } else if (event.key === 'Tab') {
                event.preventDefault();
                setIndex((value) => (items.length ? (value + 1) % items.length : 0));
              } else if (event.key === 'Enter') {
                event.preventDefault();
                execute(items[index]);
              }
            }}
            placeholder={tr('command.placeholder')}
            aria-label={tr('command.inputLabel')}
            data-command-input="true"
            className="min-w-0 flex-1 bg-transparent text-[14px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.45)] focus:outline-none"
            spellCheck={false}
            autoComplete="off"
          />
          <button
            type="button"
            onClick={close}
            aria-label={tr('command.close')}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[13px] text-[rgb(var(--lg-fg-rgb)/0.6)] hover:bg-white/[0.1]"
          >
            ×
          </button>
        </div>
        {query.startsWith('?') || showHelp ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-4 text-[12px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.75)]" data-command-help="true">
            <p className="font-semibold text-[rgb(var(--lg-fg-rgb))]">{tr('command.helpTitle')}</p>
            <ul className="mt-2 space-y-1.5">
              <li>{tr('command.helpPrefixes')}</li>
              <li>{tr('command.helpJump')}</li>
              <li>{tr('command.helpKeys')}</li>
              <li>{tr('command.helpZen')}</li>
            </ul>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto p-1.5" role="listbox" aria-label={tr('command.results')}>
            {items.length === 0 ? (
              <p className="px-3 py-6 text-center text-[12px] text-[rgb(var(--lg-fg-rgb)/0.5)]">
                {tr('command.empty')}
              </p>
            ) : (
              [...grouped.entries()].map(([group, list]) => (
                <div key={group} role="group" aria-label={group}>
                  <p className="px-2.5 pb-1 pt-2 text-[9.5px] tracking-[0.14em] text-[rgb(var(--lg-fg-rgb)/0.45)]">{group}</p>
                  {list.map((item) => {
                    flatIndex += 1;
                    const active = flatIndex === index;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        data-command-item={item.kind}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => execute(item)}
                        className={cx(
                          'flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[12.5px] transition-colors',
                          active ? 'bg-white/[0.16] text-[rgb(var(--lg-fg-rgb))]' : 'text-[rgb(var(--lg-fg-rgb)/0.78)] hover:bg-white/[0.09]',
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {item.subtitle && <span className="max-w-[45%] shrink-0 truncate text-[10px] text-[rgb(var(--lg-fg-rgb)/0.45)]">{item.subtitle}</span>}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        )}
        <div className="flex shrink-0 items-center gap-2 border-t border-white/[0.1] px-3 py-2 text-[10px] text-[rgb(var(--lg-fg-rgb)/0.5)]">
          <span>{tr('command.footerPrefix')}</span>
          <span className="ml-auto">{tr('command.footerKeys')}</span>
        </div>
      </div>
    </div>
  );
}