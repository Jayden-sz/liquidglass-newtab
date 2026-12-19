import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { GrantButton } from '../components/GrantButton';
import { useAppStore } from '../store/useAppStore';
import { spring, useTransition } from '../hooks/useMotion';
import { isPermissionGranted } from '../lib/permissions';
import { supports } from '../lib/compat';
import { useT } from '../i18n/useT';

interface LocalItem {
  id: number;
  name: string;
  path: string;
  bytes: number;
  time: number;
  done: boolean;
}

const sizeLabel = (bytes: number): string => {
  if (!bytes) return '';
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
};

const timeLabel = (ts: number): string => {
  const diff = Date.now() - ts;
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return `${Math.floor(diff / 86_400_000)} 天前`;
};

/** 最近下载：直接读浏览器的下载记录，点条目打开文件，长按/右键在文件夹里显示 */
export function DownloadsWidget() {
  const [items, setItems] = useState<LocalItem[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const aliveRef = useRef(true);
  const pushToast = useAppStore((state) => state.pushToast);
  const t = useTransition(spring);
  const tr = useT();

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const load = useCallback(() => {
    // downloads 是可选权限：先查是否已授权，再确认 API 真的存在
    void (async () => {
      const granted = (await isPermissionGranted('downloads')) && supports.downloads();
      if (!aliveRef.current) return;
      if (!granted) {
        setDenied(true);
        setItems([]);
        setError('');
        setLoading(false);
        return;
      }
      setDenied(false);
      if (!supports.downloads()) {
        setError('当前浏览器没有开放下载记录接口');
        setLoading(false);
        return;
      }
      chrome.downloads.search({ limit: 12, orderBy: ['-startTime'] }, (results) => {
        if (!aliveRef.current) return;
        // chrome.runtime.lastError 在无权限时才会出现，用 void 读一下防止未处理
        void chrome.runtime.lastError;
        setItems(
          results.map((item) => ({
            id: item.id,
            name: item.filename.split(/[\\/]/).pop() || item.filename,
            path: item.filename,
            bytes: item.fileSize ?? item.totalBytes ?? 0,
            time: item.startTime ? new Date(item.startTime).getTime() : Date.now(),
            done: item.state === 'complete',
          })),
        );
        setError('');
        setLoading(false);
      });
    })();
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 30_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const grantAndReload = () => {
    setLoading(true);
    load();
  };

  const openFolder = () => {
    if (typeof chrome !== 'undefined' && chrome.downloads?.showDefaultFolder) {
      chrome.downloads.showDefaultFolder();
      return;
    }
    pushToast({ title: '打不开下载文件夹', detail: '浏览器没有提供该接口', tone: 'info' });
  };

  return (
    <GlassCard className="flex h-full w-full flex-col overflow-hidden p-4">
      <div className="flex shrink-0 items-center justify-between">
        <p className="text-[10.5px] font-medium uppercase tracking-[0.22em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Downloads</p>
        <button
          type="button"
          onClick={openFolder}
          aria-label="打开下载文件夹"
          title="打开下载文件夹"
          className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.5)] transition-colors duration-200 hover:bg-white/[0.14] hover:text-[rgb(var(--lg-fg-rgb))]"
        >
          <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
            <path
              d="M1.6 3.4h3l1 1.2h5v5.2a.8.8 0 0 1-.8.8H2.4a.8.8 0 0 1-.8-.8V3.4Z"
              stroke="currentColor"
              strokeWidth="1.1"
              fill="none"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>

      <div className="mt-2 min-h-0 flex-1 overflow-y-auto no-scrollbar">
        {loading && (
          <div className="space-y-2" aria-live="polite">
            {[0, 1, 2].map((index) => (
              <div key={index} className="h-8 animate-pulse rounded-lg bg-white/[0.07]" />
            ))}
          </div>
        )}

        {!loading && !denied && items.length === 0 && (
          <p className="px-1 py-4 text-[11px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.5)]">
            {error || '还没有下载记录'}
          </p>
        )}

        {!loading && denied && (
          <div className="px-1 py-1.5" data-permission-degraded="downloads">
            <p className="text-[11px] font-medium text-[rgb(var(--lg-fg-rgb)/0.78)]">{tr('gate.downloads.title')}</p>
            <p className="mt-1 text-[10px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.5)]">{tr('gate.downloads.body')}</p>
            <div className="mt-2">
              <GrantButton permission="downloads" onGranted={grantAndReload} compact />
            </div>
          </div>
        )}

        <ul className="space-y-[2px]">
          {items.slice(0, 8).map((item, index) => (
            <motion.li
              key={`${item.id}-${index}`}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ ...t, delay: Math.min(index, 6) * 0.025 }}
            >
              <button
                type="button"
                onClick={() => {
                  if (!item.done) {
                    pushToast({ title: '文件还没下载完', detail: item.name, tone: 'info' });
                    return;
                  }
                  if (typeof chrome !== 'undefined' && chrome.downloads?.open) {
                    chrome.downloads.open(item.id);
                    return;
                  }
                  const href = `file:///${item.path.replace(/\\/g, '/')}`;
                  window.open(href, '_blank');
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  if (typeof chrome !== 'undefined' && chrome.downloads?.show) chrome.downloads.show(item.id);
                }}
                title={`${item.path}\n点击打开，右键在文件夹中显示`}
                className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors duration-200 hover:bg-white/[0.08]"
              >
                <span
                  aria-hidden="true"
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-md border border-white/[0.1] bg-white/[0.06] text-[8px] uppercase text-[rgb(var(--lg-fg-rgb)/0.6)]"
                >
                  {item.name.includes('.') ? item.name.split('.').pop()?.slice(0, 3) : '—'}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] text-[rgb(var(--lg-fg-rgb)/0.85)]">{item.name}</span>
                  <span className="flex items-center gap-1.5 text-[9px] text-[rgb(var(--lg-fg-rgb)/0.42)]">
                    <span className="tnum">{timeLabel(item.time)}</span>
                    {item.done ? <span className="tnum">{sizeLabel(item.bytes)}</span> : <span className="text-[#F3DCA8]">下载中</span>}
                  </span>
                </span>
              </button>
            </motion.li>
          ))}
        </ul>
      </div>
    </GlassCard>
  );
}