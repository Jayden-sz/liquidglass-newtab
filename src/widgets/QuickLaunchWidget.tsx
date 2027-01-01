import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useConfirm } from '../components/ConfirmDialog';
import { QuickIcon } from '../components/QuickIcon';
import { QUICK_LIMIT, useAppStore, type QuickFolder, type QuickItem } from '../store/useAppStore';
import { useT } from '../i18n/useT';
import { spring, useTransition } from '../hooks/useMotion';
import { cx } from '../lib/format';
import { extOf, listLocalFolder, openFilePath, openLocalChild, openLocalFile, type LocalEntry } from '../lib/localFiles';

const GAP = 8;
const MIN_ROW = 48;
const MIN_CELL = 86;
const COMPACT_HEIGHT = 188;

interface FolderTile extends QuickFolder {
  items: QuickItem[];
}

interface LocalFolderView {
  title: string;
  key: string;
  items: LocalEntry[];
  loading: boolean;
  error?: string;
}

const isLocal = (item: QuickItem): boolean => item.kind === 'file' || item.kind === 'dir';

/**
 * 快捷启动：栏位随数量自动扩容；支持文件夹分组与本地文件 / 文件夹；
 * 卡片被拉扁时改为按行吸附的滚动，滚轮一次走一行，右侧不显示滚动条。
 */
export function QuickLaunchWidget() {
  const quick = useAppStore((state) => state.quick);
  const folderList = useAppStore((state) => state.quickFolders);
  const pushToast = useAppStore((state) => state.pushToast);
  const t = useTransition(spring);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const wheelLock = useRef(0);
  const localRequestRef = useRef(0);
  const [box, setBox] = useState({ w: 0, h: 0, cardH: 0 });
  const [overflow, setOverflow] = useState(false);
  const [atBottom, setAtBottom] = useState(false);
  const [openFolder, setOpenFolder] = useState<string | null>(null);
  const [localFolder, setLocalFolder] = useState<LocalFolderView | null>(null);
  const { ask, dialog: confirmDialog } = useConfirm();

  useLayoutEffect(() => {
    const card = cardRef.current;
    const scroller = scrollRef.current;
    const grid = gridRef.current;
    if (!card || !scroller || !grid) return;
    const measure = () => {
      const next = { w: scroller.clientWidth, h: scroller.clientHeight, cardH: card.clientHeight };
      setBox((prev) =>
        prev.w === next.w && prev.h === next.h && prev.cardH === next.cardH ? prev : next,
      );
      setOverflow(scroller.scrollHeight > scroller.clientHeight + 2);
      setAtBottom(scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    observer.observe(scroller);
    observer.observe(grid);
    return () => observer.disconnect();
  }, []);

  /** 文件夹按创建顺序排前面，剩下的散装入口跟在后面 */
  const folders = useMemo<FolderTile[]>(
    () =>
      folderList.map((folder) => ({
        ...folder,
        items: quick.filter((item) => item.folder === folder.id),
      })),
    [folderList, quick],
  );
  const loose = useMemo(
    () => quick.filter((item) => !item.folder || !folderList.some((folder) => folder.id === item.folder)),
    [quick, folderList],
  );
  const entryCount = folders.length + loose.length;

  const active = folders.find((folder) => folder.id === openFolder) ?? null;

  const compact = box.cardH > 0 && box.cardH < COMPACT_HEIGHT;
  const width = box.w || 780;
  const columnsByWidth = Math.max(2, Math.floor((width + GAP) / (MIN_CELL + GAP)));
  const preferred =
    entryCount > 24 ? 7 : entryCount > 16 ? 6 : entryCount > 12 ? 5 : entryCount > 8 ? 4 : Math.max(2, Math.min(4, entryCount || 2));
  const columns = Math.max(1, Math.min(preferred, columnsByWidth, Math.max(1, entryCount || 1)));
  const rows = Math.max(1, Math.ceil(entryCount / columns));
  const available = Math.max(0, box.h);
  // 只显示整数行：滚到任何一步都不会把半行图标切在卡片底边上
  const fitRows = available > 0 ? Math.max(1, Math.floor((available + GAP) / (MIN_ROW + GAP))) : 1;
  const fitted = available > 0 ? (available - GAP * (fitRows - 1)) / fitRows : MIN_ROW;
  const rowH = Math.max(MIN_ROW, fitted);
  const step = rowH + GAP;
  const showLabel = rowH >= 46;
  const iconSize = rowH < 56 ? 18 : 24;
  const itemGap = rowH < 56 ? 4 : 6;

  const tr = useT();
  // 快捷启动以滚动翻页，这里把总页数显式标出来，避免用户以为下面的入口被截掉
  const pageCount = Math.max(1, Math.ceil(rows / fitRows));

  const scrollByStep = useCallback((direction: 1 | -1) => {
    const scroller = scrollRef.current;
    if (!scroller || scroller.scrollHeight <= scroller.clientHeight + 2) return;
    const index = Math.round(scroller.scrollTop / step);
    const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const top = Math.max(0, Math.min(maxTop, (index + direction) * step));
    scroller.scrollTo({ top, behavior: 'smooth' });
  }, [step]);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const onWheel = (event: WheelEvent) => {
      if (scroller.scrollHeight <= scroller.clientHeight + 2) return;
      event.preventDefault();
      const now = Date.now();
      if (now < wheelLock.current) return;
      wheelLock.current = now + 420;
      scrollByStep(event.deltaY >= 0 ? 1 : -1);
    };
    // 快捷启动有独立整行滚动步进，需要阻止外层滚动；清理函数成对移除监听
    scroller.addEventListener('wheel', onWheel, { passive: false });
    return () => scroller.removeEventListener('wheel', onWheel);
  }, [scrollByStep]);

  const closeLocalFolder = useCallback(() => {
    localRequestRef.current += 1;
    setLocalFolder(null);
  }, []);

  useEffect(() => () => {
    // 卸载后让在途的本地文件夹读取失效
    localRequestRef.current += 1;
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (localFolder) closeLocalFolder();
      else setOpenFolder(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [localFolder, closeLocalFolder]);

  /** 本地文件 / 文件夹一旦点开就会离开首页：先确认一下，避免误触 */
  const requestOpenLocal = async (item: QuickItem) => {
    const folder = item.kind === 'dir';
    const confirmed = await ask({
      title: folder ? `打开文件夹「${item.title}」？` : `用浏览器打开「${item.title}」？`,
      description: folder
        ? '会在卡片里展开这个文件夹的本地内容。只打开你信任的文件夹。'
        : '本地文件会交给浏览器处理；HTML 会直接渲染，相对路径的图片可能加载不到。只打开你信任的文件。',
      confirmLabel: '打开',
      tone: 'caution',
    });
    if (confirmed) await openLocal(item);
  };

  const openLocal = async (item: QuickItem) => {
    if (!item.localKey) return;
    if (item.kind === 'dir') {
      const requestId = localRequestRef.current + 1;
      localRequestRef.current = requestId;
      setLocalFolder({ title: item.title, key: item.localKey, items: [], loading: true });
      try {
        const items = await listLocalFolder(item.localKey);
        if (localRequestRef.current !== requestId) return;
        setLocalFolder({ title: item.title, key: item.localKey, items, loading: false });
      } catch (error) {
        if (localRequestRef.current !== requestId) return;
        setLocalFolder({
          title: item.title,
          key: item.localKey,
          items: [],
          loading: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      return;
    }
    const result = await openLocalFile(item.localKey);
    if (!result.ok) pushToast({ title: '打不开这个文件', detail: result.message, tone: 'error' });
    else if (result.html) pushToast({ title: 'HTML 已交给浏览器', detail: '相对路径的图片可能加载不到', tone: 'info' });
  };

  const tileClass =
    'quick-item group relative flex h-full min-h-0 flex-col items-center justify-center overflow-hidden rounded-[14px] border border-white/[0.12] bg-white/[0.075] px-1 text-center transition-[transform,background-color,border-color,box-shadow] duration-500 ease-spring hover:-translate-y-[3px] hover:border-white/[0.26] hover:bg-white/[0.13] hover:shadow-[0_14px_28px_rgba(3,7,18,0.45)] focus-visible:border-[#E4B863]/[0.55] focus-visible:outline-none';

  const renderTile = (item: QuickItem, delay: number) => {
    const inner = (
      <>
        <span
          className="relative grid shrink-0 place-items-center rounded-full border border-white/[0.16] bg-white/[0.08] transition-colors duration-500 group-hover:border-white/[0.3] group-hover:bg-white/[0.14]"
          style={{ width: iconSize + 10, height: iconSize + 10 }}
        >
          <QuickIcon item={item} size={iconSize} />
          {isLocal(item) && (
            <span
              aria-hidden="true"
              className="absolute -bottom-[1px] -right-[1px] grid h-[11px] w-[11px] place-items-center rounded-full border border-[#0B1322] bg-[#E4B863]/[0.85] text-[6px] font-semibold text-[#1B2434]"
            >
              {item.kind === 'dir' ? 'D' : 'F'}
            </span>
          )}
        </span>
        {showLabel && (
          <span className="w-full truncate px-0.5 text-[10.5px] leading-4 text-[rgb(var(--lg-fg-rgb)/0.8)]">{item.title}</span>
        )}
      </>
    );

    if (isLocal(item)) {
      return (
        <motion.button
          key={item.id}
          type="button"
          onClick={() => void requestOpenLocal(item)}
          title={`${item.title} · 本地${item.kind === 'dir' ? '文件夹' : '文件'}`}
          aria-label={`打开本地${item.kind === 'dir' ? '文件夹' : '文件'} ${item.title}`}
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ ...t, delay: Math.min(delay, 10) * 0.022 }}
          className={tileClass}
          style={{ gap: itemGap }}
        >
          {inner}
        </motion.button>
      );
    }

    const isFileUrl = /^file:\/\//i.test(item.url);
    return (
      <motion.a
        key={item.id}
        href={item.url}
        title={item.url}
        aria-label={`打开 ${item.title}`}
        onClick={(event) => {
          if (!isFileUrl) return;
          event.preventDefault();
          void openFilePath(item.url).then((result) => {
            if (!result.ok) pushToast({ title: '打不开本地路径', detail: result.message, tone: 'error' });
          });
        }}
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ ...t, delay: Math.min(delay, 10) * 0.022 }}
        className={tileClass}
        style={{ gap: itemGap }}
      >
        {inner}
      </motion.a>
    );
  };

  return (
    <GlassCard
      ref={cardRef}
      className={cx('relative flex h-full w-full flex-col', compact ? 'p-2.5' : 'p-4')}
      style={{ width: '100%' }}
      data-quick-count={quick.length}
      data-quick-limit={QUICK_LIMIT}
      data-quick-pages={pageCount}
    >
      <div className={cx('flex shrink-0 items-center justify-between px-1', compact && 'sr-only')}>
        <p className="text-[10.5px] font-medium uppercase tracking-[0.22em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Quick Launch</p>
        <p
          className="tnum flex items-center gap-2 text-[10px] text-[rgb(var(--lg-fg-rgb)/0.45)]"
          title={tr('quick.pageHintDetail', { used: quick.length, limit: QUICK_LIMIT })}
        >
          <span>{tr('quick.count', { used: quick.length, limit: QUICK_LIMIT })}</span>
          {pageCount > 1 && (
            <span data-quick-page-hint="true" className="text-[#F3DCA8]/[0.85]">
              {tr('quick.pageHint', { pages: pageCount })}
            </span>
          )}
        </p>
      </div>

      <div
        ref={scrollRef}
        role="region"
        aria-label={`快捷入口，共 ${entryCount} 项`}
        tabIndex={0}
        onScroll={(event) => {
          const node = event.currentTarget;
          setAtBottom(node.scrollTop + node.clientHeight >= node.scrollHeight - 4);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'PageDown') {
            event.preventDefault();
            scrollByStep(1);
          } else if (event.key === 'ArrowUp' || event.key === 'PageUp') {
            event.preventDefault();
            scrollByStep(-1);
          }
        }}
        className={cx(
          'quick-scroller no-scrollbar relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden focus-visible:outline-none',
          compact ? 'mt-0' : 'mt-3',
        )}
      >
        <div
          ref={gridRef}
          className="grid w-full content-start"
          style={{
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${rows}, ${rowH}px)`,
            gap: `${GAP}px`,
          }}
        >
          {folders.map((folder, index) => (
            <motion.button
              key={folder.id}
              type="button"
              onClick={() => setOpenFolder(folder.id)}
              title={`${folder.title} · ${folder.items.length} 个入口`}
              aria-label={`打开文件夹 ${folder.title}`}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ ...t, delay: Math.min(index, 10) * 0.022 }}
              className="quick-item group relative flex h-full min-h-0 flex-col items-center justify-center overflow-hidden rounded-[14px] border border-white/[0.16] bg-white/[0.09] px-1 text-center transition-[transform,background-color,border-color,box-shadow] duration-500 ease-spring hover:-translate-y-[3px] hover:border-[#E4B863]/[0.4] hover:bg-white/[0.14] hover:shadow-[0_14px_28px_rgba(3,7,18,0.45)] focus-visible:border-[#E4B863]/[0.55] focus-visible:outline-none"
              style={{ gap: itemGap }}
            >
              {/* 文件夹预览：2×2 的小图标，像 iOS 的文件夹 */}
              <span
                className="grid shrink-0 grid-cols-2 place-items-center rounded-[9px] border border-white/[0.14] bg-white/[0.07] p-[3px]"
                style={{ width: iconSize + 14, height: iconSize + 14, gap: 2 }}
              >
                {Array.from({ length: 4 }).map((_, slot) => {
                  const item = folder.items[slot];
                  return (
                    <span key={slot} className="grid h-full w-full place-items-center overflow-hidden rounded-[3px] bg-white/[0.06]">
                      {item ? <QuickIcon item={item} size={Math.max(7, iconSize / 2 - 2)} /> : null}
                    </span>
                  );
                })}
              </span>
              {showLabel && (
                <span className="w-full truncate px-0.5 text-[10.5px] leading-4 text-[rgb(var(--lg-fg-rgb)/0.85)]">{folder.title}</span>
              )}
              <span className="tnum absolute right-1.5 top-1 text-[8px] text-[rgb(var(--lg-fg-rgb)/0.4)]">{folder.items.length}</span>
            </motion.button>
          ))}

          {loose.map((item, index) => renderTile(item, folders.length + index))}

          {entryCount === 0 && (
            <p
              className="flex items-center justify-center rounded-2xl border border-dashed border-white/[0.12] text-center text-[12px] text-[rgb(var(--lg-fg-rgb)/0.55)]"
              style={{ gridColumn: `span ${columns}` }}
            >
              还没有快捷入口，去设置 →「快捷启动」添加
            </p>
          )}
        </div>
      </div>

      {/* 文件夹内容：在卡片内侧展开，不跳页 */}
      <AnimatePresence>
        {active && (
          <motion.div
            key={active.id}
            initial={{ opacity: 0, scale: 0.96, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 4 }}
            transition={t}
            className="absolute inset-0 z-30 flex flex-col rounded-glass p-3"
            style={{ background: 'linear-gradient(160deg, rgba(16,23,38,0.9), rgba(8,13,24,0.93))', backdropFilter: 'blur(22px)' }}
            role="dialog"
            aria-label={`文件夹 ${active.title}`}
          >
            <div className="flex shrink-0 items-center justify-between gap-2">
              <p className="truncate text-[11px] font-medium text-white/85">{active.title}</p>
              <button
                type="button"
                onClick={() => setOpenFolder(null)}
                aria-label="收起文件夹"
                className="grid h-5 w-5 place-items-center rounded-full text-white/55 transition-colors duration-200 hover:bg-white/[0.12] hover:text-white"
              >
                <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M2.6 5h4.8M5 2.6 2.6 5 5 7.4" stroke="currentColor" strokeWidth="1.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            <div className="no-scrollbar mt-2 grid min-h-0 flex-1 grid-cols-4 content-start gap-1.5 overflow-y-auto">
              {active.items.length === 0 && (
                <p className="col-span-4 py-4 text-[11px] text-white/45">这个文件夹还是空的，去设置里把入口挪进来。</p>
              )}
              {active.items.map((item, index) => (
                <motion.a
                  key={item.id}
                  href={isLocal(item) ? undefined : item.url}
                  onClick={(event) => {
                    if (!isLocal(item)) return;
                    event.preventDefault();
                    void requestOpenLocal(item);
                  }}
                  title={isLocal(item) ? '本地条目' : item.url}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...t, delay: index * 0.018 }}
                  className="flex flex-col items-center gap-1 rounded-xl border border-white/[0.1] bg-white/[0.06] px-1 py-1.5 text-center transition-colors duration-300 hover:border-white/[0.24] hover:bg-white/[0.12]"
                >
                  <QuickIcon item={item} size={18} />
                  <span className="w-full truncate text-[9.5px] text-white/75">{item.title}</span>
                </motion.a>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 本地文件夹：列出里面有什么，点文件直接用浏览器打开 */}
      <AnimatePresence>
        {localFolder && (
          <motion.div
            key={localFolder.key}
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 4 }}
            transition={t}
            className="absolute inset-0 z-30 flex flex-col rounded-glass p-3"
            style={{ background: 'linear-gradient(160deg, rgba(16,23,38,0.92), rgba(8,13,24,0.95))', backdropFilter: 'blur(22px)' }}
            role="dialog"
            aria-label={`本地文件夹 ${localFolder.title}`}
          >
            <div className="flex shrink-0 items-center justify-between gap-2">
              <p className="truncate text-[11px] font-medium text-white/85">{localFolder.title}</p>
              <button
                type="button"
                onClick={closeLocalFolder}
                aria-label="收起本地文件夹"
                className="grid h-5 w-5 place-items-center rounded-full text-white/55 transition-colors duration-200 hover:bg-white/[0.12] hover:text-white"
              >
                <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M2.6 5h4.8M5 2.6 2.6 5 5 7.4" stroke="currentColor" strokeWidth="1.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            <div className="no-scrollbar mt-2 min-h-0 flex-1 overflow-y-auto">
              {localFolder.loading && <p className="py-4 text-[11px] text-white/45">正在读取…</p>}
              {localFolder.error && <p className="py-4 text-[11px] text-[#FFB4A8]">{localFolder.error}</p>}
              {!localFolder.loading && !localFolder.error && localFolder.items.length === 0 && (
                <p className="py-4 text-[11px] text-white/45">这个文件夹是空的。</p>
              )}
              <ul className="space-y-[1px]">
                {localFolder.items.map((entry) => (
                  <li key={entry.name}>
                    <button
                      type="button"
                      disabled={entry.kind === 'dir'}
                      onClick={() => {
                        if (entry.kind === 'dir') return;
                        void openLocalByFolderKey(localFolder.key, entry.name);
                      }}
                      className="flex w-full items-center gap-1.5 rounded-lg px-1 py-[4px] text-left transition-colors duration-200 hover:bg-white/[0.09] disabled:opacity-45"
                    >
                      <span aria-hidden="true" className="grid h-4 w-4 shrink-0 place-items-center rounded-[4px] bg-white/[0.1] text-[6.5px] uppercase text-white/60">
                        {entry.kind === 'dir' ? 'DIR' : extOf(entry.name) || '·'}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[10px] text-white/80">{entry.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {overflow && !atBottom && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 bottom-1.5 h-8 rounded-b-2xl bg-gradient-to-t from-[#060A13]/60 to-transparent"
        />
      )}
      {confirmDialog}
    </GlassCard>
  );

  async function openLocalByFolderKey(key: string, name: string) {
    const confirmed = await ask({
      title: `用浏览器打开「${name}」？`,
      description: '会读取这个本地文件；HTML 会直接渲染。只打开你信任的文件。',
      confirmLabel: '打开',
      tone: 'caution',
    });
    if (!confirmed) return;
    const result = await openLocalChild(key, name);
    if (!result.ok) pushToast({ title: '打不开这个文件', detail: result.message, tone: 'error' });
    else if (result.html) pushToast({ title: 'HTML 已交给浏览器', detail: '相对路径的图片可能加载不到', tone: 'info' });
  }
}