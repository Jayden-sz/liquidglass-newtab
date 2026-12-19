import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { GrantButton } from '../components/GrantButton';
import { spring, useTransition } from '../hooks/useMotion';
import { isPermissionGranted } from '../lib/permissions';
import { supports } from '../lib/compat';
import { useT } from '../i18n/useT';

interface Site {
  title: string;
  url: string;
}

const FALLBACK: Site[] = [
  { title: '哔哩哔哩', url: 'https://www.bilibili.com' },
  { title: 'GitHub', url: 'https://github.com' },
  { title: '知乎', url: 'https://www.zhihu.com' },
  { title: 'DeepSeek', url: 'https://chat.deepseek.com' },
  { title: '豆瓣', url: 'https://www.douban.com' },
  { title: '网易云音乐', url: 'https://music.163.com' },
];

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

/** 同一域名固定一个低饱和色，图标换页面也不会闪色 */
const hueOf = (value: string): number => {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) hash = (hash * 31 + value.charCodeAt(index)) % 360;
  return hash;
};

/** 常去网站：读 Edge 的 topSites；没有权限时用一组默认站点兜底 */
export function TopSitesWidget() {
  const [sites, setSites] = useState<Site[]>(FALLBACK);
  const [live, setLive] = useState(false);
  const [denied, setDenied] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const aliveRef = useRef(true);
  const t = useTransition(spring);
  const tr = useT();

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    // topSites 是可选权限：未授权时保留示例站点并给出授权入口，不假设 API 一定存在
    void (async () => {
      const granted = (await isPermissionGranted('topSites')) && supports.topSites();
      if (!aliveRef.current) return;
      if (!granted || !supports.topSites()) {
        setDenied(true);
        setLive(false);
        return;
      }
      setDenied(false);
      chrome.topSites.get((items) => {
        if (!aliveRef.current) return;
        if (chrome.runtime?.lastError) return;
        const clean = items
          .filter((item) => item.url && !item.url.startsWith('chrome://'))
          .slice(0, 8)
          .map((item) => ({ title: item.title || hostOf(item.url), url: item.url }));
        if (clean.length > 0) {
          setSites(clean);
          setLive(true);
        }
      });
    })();
  }, [reloadKey]);

  const visible = useMemo(() => sites.slice(0, 8), [sites]);

  return (
    <GlassCard className="flex h-full w-full flex-col overflow-hidden p-3.5">
      <div className="flex shrink-0 items-baseline justify-between">
        <p className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Top Sites</p>
        <span className={live ? 'text-[8px] text-[rgb(var(--lg-fg-rgb)/0.35)]' : 'text-[8px] text-[#F3DCA8]/70'}>
          {live ? '来自浏览记录' : '示例'}
        </span>
      </div>

      {denied && (
        <div className="mt-1.5 flex shrink-0 items-center justify-between gap-2" data-permission-degraded="topSites">
          <span className="min-w-0 truncate text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.5)]">{tr('gate.topSites.title')}</span>
          <GrantButton permission="topSites" compact onGranted={() => setReloadKey((key) => key + 1)} />
        </div>
      )}

      <div className="mt-2 grid min-h-0 flex-1 grid-cols-4 content-start gap-1.5 overflow-y-auto no-scrollbar">
        {visible.map((site, index) => {
          const hue = hueOf(hostOf(site.url));
          return (
            <motion.a
              key={`${site.url}-${index}`}
              href={site.url}
              title={`${site.title}\n${site.url}`}
              aria-label={`打开 ${site.title}`}
              initial={{ opacity: 0, y: 6, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ ...t, delay: Math.min(index, 8) * 0.03 }}
              className="group flex min-h-0 flex-col items-center justify-center gap-1 rounded-xl px-0.5 py-1 transition-[background-color,transform] duration-300 hover:-translate-y-[2px] hover:bg-white/[0.09]"
            >
              <span
                aria-hidden="true"
                className="grid h-7 w-7 place-items-center rounded-[10px] border border-white/[0.14] text-[11px] font-semibold text-[rgb(var(--lg-fg-rgb)/0.9)] transition-transform duration-300 group-hover:scale-105"
                style={{
                  background: `linear-gradient(155deg, hsla(${hue}, 46%, 62%, 0.34), hsla(${hue}, 46%, 38%, 0.22))`,
                }}
              >
                {(site.title.trim() || hostOf(site.url)).slice(0, 1)}
              </span>
              <span className="w-full truncate text-center text-[8.5px] leading-3 text-[rgb(var(--lg-fg-rgb)/0.62)]">
                {site.title}
              </span>
            </motion.a>
          );
        })}
      </div>
    </GlassCard>
  );
}