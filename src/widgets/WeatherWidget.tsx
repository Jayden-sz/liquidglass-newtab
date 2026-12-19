import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, type Variants } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useAppStore } from '../store/useAppStore';
import { dayLabel, fetchWeather, geocodeCity, locate, reverseGeocode, type WeatherSnapshot } from '../lib/weather';
import { relativeMinutes } from '../lib/format';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';
import { WeatherIcon } from './WeatherIcon';
import { useT } from '../i18n/useT';

const WEATHER_CACHE_KEY = 'lg.weather.cache.v1';
function readWeatherCache(): WeatherSnapshot | null {
  try {
    const raw = window.localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as WeatherSnapshot;
    if (!data || typeof data.temp !== 'number' || !Array.isArray(data.days)) return null;
    return data;
  } catch {
    return null;
  }
}
function writeWeatherCache(snapshot: WeatherSnapshot) {
  try {
    window.localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // 存储配额满或隐私模式：缓存失败不影响展示
  }
}

type Status = 'idle' | 'loading' | 'ready' | 'error';
type View = 'today' | 'tomorrow' | 'week';

const VIEWS: Array<{ id: View; label: string }> = [
  { id: 'today', label: '今天' },
  { id: 'tomorrow', label: '明天' },
  { id: 'week', label: '一周' },
];

/**
 * 内容切换方向：按「药丸从左到右」的顺序走。
 * 往右切（今天→明天）时新内容从左侧推入、旧内容向右让开，整体向右滑；
 * 往左切则完全相反。用 custom 把方向传给 variants，来回切不会反着动。
 */
const PANE: Variants = {
  enter: (dir: number) => ({ opacity: 0, x: -24 * dir }),
  center: { opacity: 1, x: 0 },
  exit: (dir: number) => ({ opacity: 0, x: 18 * dir }),
};

export function WeatherWidget() {
  const weather = useAppStore((state) => state.weather);
  const setWeather = useAppStore((state) => state.setWeather);
  const openCardSettings = useAppStore((state) => state.openCardSettings);
  const tr = useT();
  const [snap, setSnap] = useState<WeatherSnapshot | null>(() => readWeatherCache());
  const [cached, setCached] = useState(() => readWeatherCache() !== null);
  const [status, setStatus] = useState<Status>(() => (readWeatherCache() ? 'ready' : 'idle'));
  const [message, setMessage] = useState('');
  const [tick, setTick] = useState(0);
  const [view, setView] = useState<View>('today');
  /** 切换方向：+1 向右，-1 向左 */
  const [dir, setDir] = useState(1);
  const changeView = useCallback(
    (next: View) => {
      const from = VIEWS.findIndex((item) => item.id === view);
      const to = VIEWS.findIndex((item) => item.id === next);
      if (to === from) {
        // 再点当前项就顺延到下一个视图，不用来回挪鼠标；方向跟着药丸走
        const next = (from + 1) % VIEWS.length;
        setDir(next > from ? 1 : -1);
        setView(VIEWS[next].id);
        return;
      }
      setDir(to > from ? 1 : -1);
      setView(next);
    },
    [view],
  );
  const geoRequested = useRef(false);
  const t = useTransition(spring);
  const ok = useMotionOK();

  /** 兜底城市：不等定位，先用设置里的城市把卡片填上，避免「定位中」空等 8 秒 */
  useEffect(() => {
    if (weather.lat != null && weather.lon != null) return;
    let cancelled = false;
    setStatus((prev) => (prev === 'error' ? 'loading' : prev));

    (async () => {
      try {
        const city = await geocodeCity(weather.city || '深圳');
        if (!city) throw new Error('没有找到这个城市');
        if (cancelled) return;
        // 万一精确定位已经先一步写回了坐标，就别用城市中心坐标盖掉它
        const current = useAppStore.getState().weather;
        if (current.lat != null && current.lon != null) return;
        setWeather({ lat: city.lat, lon: city.lon, label: city.label });
      } catch {
        if (cancelled) return;
        setStatus('error');
        setMessage(tr('weather.geoFailed'));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [weather.lat, weather.lon, weather.city, setWeather, tr]);

  /** 精修：拿到定位后覆盖城市级坐标，并逆地理出街区/城市名 */
  useEffect(() => {
    if (!weather.useGeo) {
      geoRequested.current = false;
      return;
    }
    if (geoRequested.current) return;
    geoRequested.current = true;
    let cancelled = false;

    (async () => {
      try {
        const point = await locate();
        const label = await reverseGeocode(point.lat, point.lon);
        if (!cancelled) setWeather({ lat: point.lat, lon: point.lon, label: label ?? weather.city });
      } catch {
        // 定位被拒绝：城市兜底已在跑，不在这里报错
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [weather.useGeo, weather.city, setWeather]);

  useEffect(() => {
    if (weather.lat == null || weather.lon == null) return;
    let cancelled = false;
    setStatus((prev) => (prev === 'ready' ? 'ready' : 'loading'));

    fetchWeather(weather.lat, weather.lon, weather.label || weather.city || '当前位置')
      .then((data) => {
        if (cancelled) return;
        setSnap(data);
        setCached(false);
        writeWeatherCache(data);
        setStatus('ready');
        setMessage('');
      })
      .catch(() => {
        if (cancelled) return;
        // 失败时保留上一次成功缓存，只把状态标成失败，卡片仍然可读
        const fallback = readWeatherCache();
        if (fallback) {
          setSnap(fallback);
          setCached(true);
          setStatus('ready');
          setMessage(tr('weather.failed'));
        } else {
          setStatus('error');
          setMessage(tr('weather.failed'));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [weather.lat, weather.lon, weather.label, weather.city, tick, tr]);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 15 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  const refresh = useCallback(() => setTick((value) => value + 1), []);
  const tomorrow = snap?.days[1] ?? null;
  const days = snap?.days ?? [];

  return (
    <GlassCard
      className="flex h-full w-full flex-col overflow-hidden p-5"
      hover
      data-weather-ready={snap ? 'true' : 'false'}
      data-weather-status={status}
      data-weather-cached={cached ? 'true' : 'false'}
    >
      <div className="flex shrink-0 items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Weather</p>
          <p className="mt-[2px] truncate text-[12px] text-secondary" title={snap?.place || weather.label}>
            <button
              type="button"
              onClick={() => openCardSettings('weather')}
              aria-label={tr('weather.settings')}
              title={tr('weather.settings')}
              className="max-w-full truncate text-left underline-offset-2 hover:underline"
            >
              {snap?.place || weather.label || tr('weather.loading')}
            </button>
          </p>
          {cached && message && (
            <p data-weather-degraded="true" className="mt-0.5 truncate text-[9px] text-[#F3DCA8]/[0.85]">
              {message}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <div
            className="group/view relative flex items-center gap-[1px] overflow-hidden rounded-full border border-white/[0.1] bg-white/[0.045] p-[2px] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
            role="group"
            aria-label="天气视图"
            onPointerMove={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              event.currentTarget.style.setProperty('--pv-x', `${((event.clientX - rect.left) / rect.width) * 100}%`);
            }}
          >
            {/* 跟随指针的柔光：一排小胶囊不再是死板的按钮组 */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full opacity-0 transition-opacity duration-500 group-hover/view:opacity-100"
              style={{ background: 'radial-gradient(58% 130% at var(--pv-x, 50%) 50%, rgba(255,255,255,0.16), transparent 72%)' }}
            />
            {VIEWS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => changeView(item.id)}
                aria-pressed={view === item.id}
                title={view === item.id ? '再点一下切到下一个视图' : `看${item.label}`}
                className="relative rounded-full px-[7px] py-[2px] text-[9px] transition-colors duration-300"
              >
                {view === item.id && (
                  <motion.span
                    layoutId="weather-view"
                    transition={{ type: 'spring', stiffness: 470, damping: 34, mass: 0.7 }}
                    className="absolute inset-0 rounded-full"
                    style={{
                      background: 'linear-gradient(180deg, rgba(72,80,96,0.96) 0%, rgba(42,48,62,0.96) 100%)',
                      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), 0 3px 10px rgba(0,0,0,0.32)',
                    }}
                    aria-hidden="true"
                  />
                )}
                <span
                  className={
                    view === item.id
                      ? 'relative font-medium text-[#E8EDF6]'
                      : 'relative text-[rgb(var(--lg-fg-rgb)/0.58)] transition-colors duration-300 group-hover/view:text-[rgb(var(--lg-fg-rgb)/0.78)]'
                  }
                >
                  {item.label}
                </span>
              </button>
            ))}
          </div>
          <motion.button
            type="button"
            onClick={refresh}
            aria-label={tr('weather.refresh')}
            className="grid h-6 w-6 place-items-center rounded-full border border-white/[0.12] bg-white/[0.08] text-[rgb(var(--lg-fg-rgb)/0.7)] hover:bg-white/[0.16] hover:text-[rgb(var(--lg-fg-rgb))]"
            whileHover={{ rotate: 90 }}
            whileTap={{ scale: 0.92 }}
            transition={t}
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4.5 12a7.5 7.5 0 0 1 12.6-5.4M19.5 12a7.5 7.5 0 0 1-12.6 5.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              <path d="M17.4 3.2v3.8h-3.8M6.6 20.8v-3.8h3.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </motion.button>
        </div>
      </div>

      {status === 'error' ? (
        <div className="mt-3">
          <p className="text-[12px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.8)]">{message}</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={refresh}
              className="rounded-full border border-white/[0.15] bg-white/[0.1] px-3 py-1 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.85)] hover:bg-white/[0.16]"
            >
              {tr('weather.retry')}
            </button>
            <button
              type="button"
              onClick={() => openCardSettings('weather')}
              className="rounded-full border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.15] px-3 py-1 text-[11px] text-[#F3DCA8] hover:bg-[#E4B863]/[0.22]"
            >
              {tr('weather.settings')}
            </button>
          </div>
        </div>
      ) : (
        <div className="relative mt-2 min-h-0 flex-1">
          <AnimatePresence initial={false} mode="wait" custom={dir}>
            <motion.div
              key={view}
              custom={dir}
              variants={ok ? PANE : undefined}
              initial={ok ? 'enter' : false}
              animate="center"
              exit={ok ? 'exit' : { opacity: 0 }}
              transition={t}
              className="absolute inset-0 flex flex-col"
            >
              {view === 'today' &&
                (snap ? (
                  <>
                    <div className="flex flex-1 items-center justify-between gap-2">
                      <div>
                        <p className="tnum font-display text-[40px] font-semibold leading-none tracking-tight text-[rgb(var(--lg-fg-rgb))]">
                          {snap.temp}°
                        </p>
                        <p className="mt-1 text-[12px] text-secondary">
                          {snap.label} · 体感 {snap.feels}°
                        </p>
                      </div>
                      <div className="shrink-0 opacity-95">
                        <WeatherIcon kind={snap.kind} isDay={snap.isDay} size={62} />
                      </div>
                    </div>
                    <div className="mt-auto flex items-center gap-2 text-[10px] text-muted">
                      <span className="whitespace-nowrap">湿度 {snap.humidity}%</span>
                      <span className="h-[1px] w-2.5 shrink-0 bg-white/[0.2]" aria-hidden="true" />
                      <span className="whitespace-nowrap">风速 {snap.wind} km/h</span>
                      <span className="ml-auto truncate text-[9px] text-[rgb(var(--lg-fg-rgb)/0.42)]">
                        {cached
                          ? tr('weather.cached', { time: relativeMinutes(snap.updatedAt) })
                          : status === 'loading'
                            ? tr('weather.updated')
                            : relativeMinutes(snap.updatedAt)}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-1 items-center justify-between gap-3" aria-live="polite">
                    <div className="space-y-1.5">
                      <div className="h-7 w-14 animate-pulse rounded-lg bg-white/[0.1]" />
                      <div className="h-2.5 w-20 animate-pulse rounded-full bg-white/[0.08]" />
                    </div>
                    <div className="grid h-[42px] w-[42px] place-items-center rounded-full border border-white/[0.1] bg-white/[0.05]">
                      <span className="text-[9px] text-[rgb(var(--lg-fg-rgb)/0.6)]">{tr('weather.loading')}</span>
                    </div>
                  </div>
                ))}

              {view === 'tomorrow' &&
                (tomorrow ? (
                  <>
                    <div className="flex flex-1 items-center justify-between gap-2">
                      <div>
                        <p className="text-[10.5px] uppercase tracking-[0.18em] text-[rgb(var(--lg-fg-rgb)/0.5)]">{dayLabel(tomorrow.date)}</p>
                        <p className="tnum font-display mt-1 text-[36px] font-semibold leading-none tracking-tight text-[rgb(var(--lg-fg-rgb))]">
                          {tomorrow.max}°
                          <span className="ml-1 text-[18px] font-medium text-[rgb(var(--lg-fg-rgb)/0.5)]">{tomorrow.min}°</span>
                        </p>
                        <p className="mt-1 text-[12px] text-secondary">
                          {tomorrow.label} · 降水 {tomorrow.precipitation}%
                        </p>
                      </div>
                      <WeatherIcon kind={tomorrow.kind} isDay size={58} />
                    </div>
                    <p className="mt-auto text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.42)]">
                      {snap ? `${snap.place} 明日预报 · ${relativeMinutes(snap.updatedAt)}` : ''}
                    </p>
                  </>
                ) : (
                  <p className="mt-4 text-[12px] text-[rgb(var(--lg-fg-rgb)/0.6)]">还没有明天的数据，稍等刷新</p>
                ))}

              {view === 'week' && (
                <div className="flex h-full items-end justify-between gap-1 overflow-hidden">
                  {days.length > 0 ? (
                    days.slice(0, 7).map((day, index) => (
                      <div key={day.date} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                        <span className="text-[9px] text-[rgb(var(--lg-fg-rgb)/0.45)]">{index === 0 ? '今天' : dayLabel(day.date).replace('周', '')}</span>
                        <WeatherIcon kind={day.kind} isDay size={24} />
                        <span className="tnum text-[10px] font-medium text-[rgb(var(--lg-fg-rgb)/0.88)]">{day.max}°</span>
                        <span className="tnum text-[9px] text-[rgb(var(--lg-fg-rgb)/0.45)]">{day.min}°</span>
                      </div>
                    ))
                  ) : (
                    <p className="text-[12px] text-[rgb(var(--lg-fg-rgb)/0.6)]">正在取一周预报…</p>
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      )}
    </GlassCard>
  );
}
