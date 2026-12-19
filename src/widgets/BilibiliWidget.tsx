import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useAppStore } from '../store/useAppStore';
import { fetchBilibili, fetchBiliNav, fetchFavFolders, fetchFavOwnerMid, favFolderUrl, formatCount, type BilibiliView, type VideoCard } from '../lib/bilibili';
import { cx } from '../lib/format';
import { spring, useTransition } from '../hooks/useMotion';
import { useT } from '../i18n/useT';

const TABS: Array<{ id: BilibiliView; label: string }> = [
  { id: 'popular', label: '热门' },
  { id: 'later', label: '稍后' },
  { id: 'history', label: '历史' },
  { id: 'fav', label: '收藏' },
];

/** B 站：热门 / 观看历史 / 收藏夹三选一，点条目直接开视频页 */
export function BilibiliWidget() {
  const view = useAppStore((state) => state.bilibili.view);
  const favId = useAppStore((state) => state.bilibili.favId);
  const setBilibili = useAppStore((state) => state.setBilibili);
  const [items, setItems] = useState<VideoCard[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [mid, setMid] = useState<number | null>(null);
  const autoPicked = useRef(false);
  const t = useTransition(spring);
  const tr = useT();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [wide, setWide] = useState(true);

  /** 宽/窄两套密度：卡片被手动拉窄时少显示几条、缩略图变小 */
  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      if (width > 0) setWide(width >= 260);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  /** mid 用来拼「整夹」地址；未登录时退回 medialist，不影响看视频 */
  useEffect(() => {
    let cancelled = false;
    void fetchBiliNav().then((nav) => {
      if (!cancelled) setMid(nav?.mid ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** 收藏夹留空时自动选账号里第一个：不用去设置页找 media_id */
  useEffect(() => {
    if (view !== 'fav' || favId.trim() || autoPicked.current) return;
    autoPicked.current = true;
    let cancelled = false;
    void fetchFavFolders().then(({ folders, mid: ownerMid }) => {
      if (cancelled) return;
      // 收藏夹接口自己会带 mid，顺手补上，避免 nav 慢一步时「整夹」退回 medialist
      if (ownerMid) setMid(ownerMid);
      if (folders.length === 0) return;
      setBilibili({ favId: folders[0].id });
    });
    return () => {
      cancelled = true;
    };
  }, [view, favId, setBilibili]);

  /** 手动填了 favId、但 nav 没拿到 mid 时，从公开收藏夹反查一次 */
  useEffect(() => {
    if (mid || !favId.trim()) return;
    let cancelled = false;
    void fetchFavOwnerMid(favId).then((ownerMid) => {
      if (!cancelled && ownerMid) setMid(ownerMid);
    });
    return () => {
      cancelled = true;
    };
  }, [mid, favId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchBilibili(view, favId).then((result) => {
      if (cancelled) return;
      setItems(result.items);
      setError(result.error);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [view, favId, tick]);

  // 热门会一直变：每 10 分钟静默刷新一次，切回标签页也会刷新
  useEffect(() => {
    if (view !== 'popular') return;
    const timer = window.setInterval(() => setTick((value) => value + 1), 10 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') setTick((value) => value + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [view]);

  return (
    <GlassCard
      ref={cardRef}
      className="flex h-full w-full flex-col overflow-hidden p-4"
      data-bili-variant={wide ? 'wide' : 'compact'}
      data-bili-view={view}
    >
      <div className="flex shrink-0 items-center justify-between gap-1.5">
        <p className="shrink-0 text-[10px] font-medium uppercase tracking-[0.16em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Bilibili</p>
        {view === 'fav' && favId.trim() && (
          <a
            href={favFolderUrl(mid, favId)}
            target="_blank"
            rel="noreferrer"
            title="在 B 站打开这个收藏夹页面（不是其中某个视频）"
            aria-label="打开整个收藏夹页面"
            className="flex shrink-0 items-center gap-[2px] rounded-full border border-white/[0.12] bg-white/[0.06] px-1.5 py-[1px] text-[8.5px] text-[rgb(var(--lg-fg-rgb)/0.62)] transition-colors duration-300 hover:border-[#E4B863]/[0.4] hover:text-[#F3DCA8]"
          >
            整夹
            <svg width="7" height="7" viewBox="0 0 10 10" fill="none" aria-hidden="true">
              <path d="M3.4 1.8h4.8v4.8M8 2 2.2 7.8" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-[1px] rounded-full border border-white/[0.1] bg-white/[0.05] p-[2px]">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setBilibili({ view: tab.id })}
              aria-pressed={view === tab.id}
              className={cx(
                'relative whitespace-nowrap rounded-full px-[5px] py-[1px] text-[9px] transition-colors duration-300',
                view === tab.id ? 'text-[#0B1322]' : 'text-[rgb(var(--lg-fg-rgb)/0.6)] hover:text-[rgb(var(--lg-fg-rgb))]',
              )}
            >
              {view === tab.id && (
                <motion.span
                  layoutId="bili-tab"
                  transition={t}
                  className="absolute inset-0 rounded-full bg-[#E4D5B7]"
                  aria-hidden="true"
                />
              )}
              <span className="relative">{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        <div
          className="h-full overflow-y-auto no-scrollbar"
          style={{
            paddingBottom: 2,
            maskImage: 'linear-gradient(to bottom, #000 calc(100% - 26px), transparent)',
            WebkitMaskImage: 'linear-gradient(to bottom, #000 calc(100% - 26px), transparent)',
          }}
        >
        {loading && items.length === 0 && (
          <div className="space-y-2" aria-live="polite">
            {[0, 1, 2].map((index) => (
              <div key={index} className="flex items-center gap-2">
                <div className="h-9 w-14 shrink-0 animate-pulse rounded-md bg-white/[0.09]" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-2.5 w-full animate-pulse rounded-full bg-white/[0.08]" />
                  <div className="h-2 w-2/3 animate-pulse rounded-full bg-white/[0.06]" />
                </div>
              </div>
            ))}
          </div>
        )}

        {!loading && items.length === 0 && (
          <div data-bili-empty="true" className="px-1 py-3">
            <p className="text-[11px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.55)]">
              {view === 'later'
                ? error
                  ? tr('bili.laterFailed')
                  : tr('bili.laterEmpty')
                : error || tr('bili.empty')}
            </p>
            {view === 'fav' && (
              <span className="mt-1 block text-[10px] text-[rgb(var(--lg-fg-rgb)/0.35)]">收藏夹 ID 可在设置 →「哔哩哔哩」填写</span>
            )}
            {error && (
              <button
                type="button"
                onClick={() => setTick((value) => value + 1)}
                className="mt-2 rounded-full border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.14] px-2.5 py-1 text-[10px] text-[#F3DCA8] hover:bg-[#E4B863]/[0.24]"
              >
                {tr('bili.retry')}
              </button>
            )}
          </div>
        )}

        <ul className="space-y-[6px]">
          {items.slice(0, wide ? 6 : 3).map((item, index) => (
            <motion.li
              key={item.bvid}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...t, delay: Math.min(index, 5) * 0.03 }}
            >
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                title={`${item.title}${item.author ? ` · ${item.author}` : ''}`}
                className="group flex items-center gap-2 rounded-lg p-1 transition-colors duration-300 hover:bg-white/[0.08]"
              >
                <span className={cx('relative shrink-0 overflow-hidden rounded-md bg-white/[0.08]', wide ? 'h-9 w-14' : 'h-7 w-10')}>
                  <span className="absolute inset-0 grid place-items-center text-[9px] text-[rgb(var(--lg-fg-rgb)/0.4)]">B站</span>
                  {item.cover && (
                    <img
                      src={item.cover}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={(event) => {
                        // 封面被防盗链挡住时退回占位底色，避免出现破图噪声
                        event.currentTarget.style.visibility = 'hidden';
                      }}
                      className="relative h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-[11px] leading-[1.35] text-[rgb(var(--lg-fg-rgb)/0.85)]">{item.title}</span>
                  <span className="mt-[2px] flex items-center gap-1.5 text-[9px] text-[rgb(var(--lg-fg-rgb)/0.45)]">
                    {item.author && <span className="truncate">{item.author}</span>}
                    {item.play != null && <span className="tnum shrink-0">{formatCount(item.play)} 播放</span>}
                  </span>
                </span>
              </a>
            </motion.li>
          ))}
        </ul>
        </div>
      </div>

      {!loading && error && items.length > 0 && (
        <p className="mt-1 shrink-0 text-[9px] text-[rgb(var(--lg-fg-rgb)/0.4)]">{error}</p>
      )}
    </GlassCard>
  );
}
