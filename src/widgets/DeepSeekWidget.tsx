import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useT } from '../i18n/useT';
import { useAppStore } from '../store/useAppStore';
import { fetchDeepSeekBalance, type BalanceSnapshot } from '../lib/deepseek';
import { relativeMinutes } from '../lib/format';
import { spring, useMotionOK } from '../hooks/useMotion';

/**
 * DeepSeek 状态卡：通过官方 /user/balance 接口展示真实余额与可用性。
 * 未填写 API Key 时只显示“未填写”，不生成任何模拟余额。
 */
export function DeepSeekWidget() {
  const ds = useAppStore((state) => state.deepseek);
  const openCardSettings = useAppStore((state) => state.openCardSettings);
  const tr = useT();
  const [snap, setSnap] = useState<BalanceSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const ok = useMotionOK();
  const hasKey = Boolean(ds.apiKey.trim());

  const load = useCallback(async () => {
    if (!hasKey) {
      setSnap(null);
      setError(null);
      setBusy(false);
      return;
    }
    setBusy(true);
    try {
      const data = await fetchDeepSeekBalance(ds.apiKey, ds.baseUrl);
      setSnap(data);
      setError(null);
    } catch (err) {
      setSnap(null);
      setError(err instanceof Error ? err.message : '请求失败');
    } finally {
      setBusy(false);
    }
  }, [hasKey, ds.apiKey, ds.baseUrl]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => setTick((value) => value + 1), 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (tick > 0) void load();
  }, [tick, load]);

  const liveInfo = snap?.infos[0];
  const currency = liveInfo?.currency ?? 'CNY';
  const symbol = currency === 'CNY' ? '¥' : '$';
  const ratio = (() => {
    const totalValue = Number(liveInfo?.total ?? 0);
    const granted = Number(liveInfo?.granted ?? 0);
    return totalValue > 0 ? granted / totalValue : 0;
  })();
  const clampedRatio = Math.min(1, Math.max(0, ratio));
  const available = snap?.available ?? false;
  const statusText = !hasKey
    ? tr('deepseek.unset')
    : error
      ? tr('deepseek.error')
      : busy && !snap
        ? tr('deepseek.loading')
        : available
          ? tr('deepseek.available')
          : tr('deepseek.low');

  return (
    <GlassCard className="flex h-full w-full flex-col p-4" data-deepseek-mode="live">
      <div className="flex items-center justify-between">
        <p className="text-[10.5px] font-medium uppercase tracking-[0.22em] text-[rgb(var(--lg-fg-rgb)/0.55)]">DeepSeek · API</p>
        <span className="flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.08] px-2 py-[3px] text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.7)]">
          <motion.span
            className={`h-1.5 w-1.5 rounded-full ${hasKey && !error && available ? 'bg-[#30D158]' : 'bg-[#FF9F0A]'}`}
            animate={ok ? { opacity: [1, 0.45, 1], scale: [1, 0.86, 1] } : {}}
            transition={ok ? { duration: 2.2, repeat: Infinity, ease: 'easeInOut' } : {}}
            aria-hidden="true"
          />
          {statusText}
        </span>
      </div>

      {!hasKey ? (
        <>
          <div className="mt-3">
            <p className="tnum font-display text-[30px] font-semibold leading-none tracking-tight text-[rgb(var(--lg-fg-rgb)/0.72)]">
              {tr('deepseek.unset')}
            </p>
            <p className="mt-2 text-[11.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.58)]">
              {tr('deepseek.connectHint')}
            </p>
          </div>
          <div className="mt-auto flex items-center justify-between border-t border-white/[0.1] pt-2.5">
            <span className="text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.55)]">{tr('deepseek.balance')}</span>
            <button
              type="button"
              data-deepseek-connect="true"
              onClick={() => openCardSettings('deepseek')}
              className="rounded-full border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.14] px-2.5 py-1 text-[11px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.24]"
            >
              {tr('deepseek.connect')}
            </button>
          </div>
        </>
      ) : !snap ? (
        <div className="mt-3">
          <p className="text-[13px] text-[rgb(var(--lg-fg-rgb)/0.8)]">
            {busy ? tr('deepseek.loading') : error ?? tr('deepseek.waiting')}
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => void load()}
              className="rounded-full border border-white/[0.15] bg-white/[0.1] px-3 py-1.5 text-[12px] text-[rgb(var(--lg-fg-rgb)/0.85)] hover:bg-white/[0.16]"
            >
              {tr('deepseek.retry')}
            </button>
            <button
              type="button"
              onClick={() => openCardSettings('deepseek')}
              className="rounded-full border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.15] px-3 py-1.5 text-[12px] text-[#F3DCA8] hover:bg-[#E4B863]/[0.22]"
            >
              {tr('deepseek.configure')}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <span className="text-[15px] text-secondary">{symbol}</span>
            <span className="tnum font-display text-[34px] font-semibold leading-none tracking-tight text-[rgb(var(--lg-fg-rgb))]">
              {liveInfo?.total ?? '—'}
            </span>
            <span className="ml-1 text-[12px] text-muted">{tr('deepseek.balance')}</span>
          </div>

          <div className="mt-3">
            <div className="h-[6px] w-full overflow-hidden rounded-full bg-white/[0.12]">
              <motion.div
                className="h-full w-full origin-left rounded-full"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: clampedRatio }}
                transition={ok ? spring : { duration: 0 }}
                style={{
                  background: 'linear-gradient(90deg, rgba(228,184,99,0.85), rgba(243,220,168,0.95))',
                }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-[rgb(var(--lg-fg-rgb)/0.55)]">
              <span>{tr('deepseek.grantRatio', { value: Math.round(ratio * 100) })}</span>
              <span>{Math.round(Math.min(1, ratio) * 100)}%</span>
            </div>
          </div>

          <div className="mt-auto flex items-center justify-between border-t border-white/[0.1] pt-2 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.6)]">
            <span className="flex items-center gap-1.5">
              <span className="rounded-full border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.14] px-1.5 py-[1px] text-[#F3DCA8]">
                {tr('deepseek.live')}
              </span>
              {relativeMinutes(snap.checkedAt)}
            </span>
            <button
              type="button"
              onClick={() => setTick((value) => value + 1)}
              aria-label={tr('deepseek.refresh')}
              className="text-[rgb(var(--lg-fg-rgb)/0.6)] transition-colors duration-300 hover:text-[rgb(var(--lg-fg-rgb))]"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M4.5 12a7.5 7.5 0 0 1 12.6-5.4M19.5 12a7.5 7.5 0 0 1-12.6 5.4"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <path d="M17.4 3.2v3.8h-3.8M6.6 20.8v-3.8h3.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </>
      )}
      <span className="sr-only" role="status" aria-live="polite">
        {statusText}
      </span>
    </GlassCard>
  );
}