import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useAppStore } from '../store/useAppStore';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';
import { cx } from '../lib/format';
import { useT } from '../i18n/useT';

export const PASSWORD_CLIPBOARD_TTL_MS = 30_000;

const SETS = {
  lower: 'abcdefghijkmnopqrstuvwxyz',
  upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
  digit: '23456789',
  symbol: '!@#$%^&*-_=+?',
};

function randomInt(max: number): number {
  if (max <= 0) return 0;
  const buffer = new Uint32Array(1);
  const limit = Math.floor(0xffffffff / max) * max;
  // 拒绝采样，避免取模偏差
  for (let attempt = 0; attempt < 8; attempt += 1) {
    crypto.getRandomValues(buffer);
    if (buffer[0] < limit) return buffer[0] % max;
  }
  return buffer[0] % max;
}

/** 生成密码：每一类至少一个，再补齐长度，最后洗牌 */
function generate(length: number, useUpper: boolean, useDigit: boolean, useSymbol: boolean): string {
  const groups = [SETS.lower, ...(useUpper ? [SETS.upper] : []), ...(useDigit ? [SETS.digit] : []), ...(useSymbol ? [SETS.symbol] : [])];
  const all = groups.join('');
  const chars: string[] = groups.map((group) => group[randomInt(group.length)]);
  while (chars.length < length) chars.push(all[randomInt(all.length)]);
  for (let index = chars.length - 1; index > 0; index -= 1) {
    const target = randomInt(index + 1);
    [chars[index], chars[target]] = [chars[target], chars[index]];
  }
  return chars.slice(0, length).join('');
}

/** 密码：本地生成，不联网；长度与字符集可调，一键复制 */
export function PasswordWidget() {
  const [length, setLength] = useState(16);
  const [upper, setUpper] = useState(true);
  const [digit, setDigit] = useState(true);
  const [symbol, setSymbol] = useState(false);
  const [value, setValue] = useState('');
  const [revealed, setRevealed] = useState(false);
  const clearTimer = useRef<number | null>(null);
  const pushToast = useAppStore((state) => state.pushToast);
  const ok = useMotionOK();
  const t = useTransition(spring);
  const tr = useT();

  const roll = useCallback(() => {
    setRevealed(false);
    setValue(generate(length, upper, digit, symbol));
  }, [length, upper, digit, symbol]);

  useEffect(() => {
    roll();
  }, [roll]);

  useEffect(
    () => () => {
      if (clearTimer.current !== null) window.clearTimeout(clearTimer.current);
    },
    [],
  );

  /** 复制真实密码（不是掩码），30 秒后自动清空剪贴板里的这一份 */
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      pushToast({ title: tr('password.copied'), detail: tr('password.copiedDetail'), tone: 'ok' });
      if (clearTimer.current !== null) window.clearTimeout(clearTimer.current);
      clearTimer.current = window.setTimeout(() => {
        clearTimer.current = null;
        void Promise.resolve(navigator.clipboard?.writeText(''))
          .then(() => pushToast({ title: tr('password.cleared'), tone: 'info' }))
          .catch(() => undefined);
      }, PASSWORD_CLIPBOARD_TTL_MS);
    } catch {
      pushToast({ title: tr('password.clipboardUnavailable'), tone: 'info' });
    }
  };

  const reveal = () => setRevealed(true);
  const conceal = () => setRevealed(false);

  const strength = Math.min(100, Math.round((length / 24) * 60 + [upper, digit, symbol].filter(Boolean).length * 13));

  return (
    <GlassCard className="group flex h-full w-full flex-col overflow-hidden p-3.5">
      <div className="flex shrink-0 items-center justify-between">
        <p className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Password</p>
        <button
          type="button"
          onClick={roll}
          aria-label={tr('password.regenerate')}
          className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.45)] transition-colors duration-200 hover:bg-white/[0.12] hover:text-[rgb(var(--lg-fg-rgb))]"
        >
          <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M9.8 5A4 4 0 1 0 9.4 8" stroke="currentColor" strokeWidth="1.2" fill="none" strokeLinecap="round" />
            <path d="M10 2.2v3H7" stroke="currentColor" strokeWidth="1.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      <motion.button
        type="button"
        onClick={copy}
        key={value}
        initial={ok ? { opacity: 0, y: 4 } : { opacity: 1 }}
        animate={{ opacity: 1, y: 0 }}
        transition={t}
        aria-label={tr('password.copyLabel')}
        title={tr('password.copy')}
        className="mt-2 w-full break-all rounded-[10px] border border-white/[0.12] bg-white/[0.05] px-2 py-2 text-left font-mono text-[11.5px] leading-[1.45] tracking-[0.02em] text-[rgb(var(--lg-fg-rgb)/0.92)] transition-colors duration-300 hover:border-white/[0.24] hover:bg-white/[0.1]"
      >
        {value ? (revealed ? value : '•'.repeat(value.length)) : tr('password.generating')}
      </motion.button>

      <div className="mt-1.5 flex items-center justify-between gap-2">
        <button
          type="button"
          data-password-reveal="true"
          aria-label={tr('password.reveal')}
          aria-pressed={revealed}
          title={tr('password.preview')}
          onPointerDown={(event) => {
            event.preventDefault();
            reveal();
          }}
          onPointerUp={conceal}
          onPointerLeave={conceal}
          onPointerCancel={conceal}
          onKeyDown={(event) => {
            if (event.key === ' ' || event.key === 'Enter') {
              event.preventDefault();
              reveal();
            }
          }}
          onKeyUp={conceal}
          onBlur={conceal}
          className="shrink-0 rounded-full border border-white/[0.12] px-1.5 py-[1px] text-[8.5px] leading-[12px] text-[rgb(var(--lg-fg-rgb)/0.55)] hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb)/0.85)]"
        >
          {tr('password.hold')}
        </button>
        <span
          className="h-[3px] w-14 shrink-0 overflow-hidden rounded-full bg-white/[0.1]"
          title={tr('password.strength', { value: strength })}
          data-password-ttl={PASSWORD_CLIPBOARD_TTL_MS}
        >
          <motion.div
            className="h-full rounded-full"
            animate={{ width: `${strength}%` }}
            transition={t}
            style={{ background: strength > 75 ? '#A8D8B9' : strength > 45 ? '#E4B863' : '#D89A8F' }}
          />
        </span>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <input
          type="range"
          min={8}
          max={32}
          step={1}
          value={length}
          onChange={(event) => setLength(Number(event.target.value))}
          aria-label="密码长度"
          className="min-w-0 flex-1"
        />
        <span className="tnum w-6 shrink-0 text-right text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.55)]">{length}</span>
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
        <div className="flex gap-1">
          {[
            { key: 'A', label: '大写', active: upper, toggle: () => setUpper((value) => !value) },
            { key: '9', label: '数字', active: digit, toggle: () => setDigit((value) => !value) },
            { key: '#', label: '符号', active: symbol, toggle: () => setSymbol((value) => !value) },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={item.active}
              aria-label={`包含${item.label}`}
              onClick={item.toggle}
              className={cx(
                'h-[16px] w-[22px] rounded-[5px] border text-[7.5px] leading-none transition-colors duration-300',
                item.active
                  ? 'border-[#E4B863]/[0.45] bg-[#E4B863]/[0.18] text-[#F3DCA8]'
                  : 'border-white/[0.12] text-[rgb(var(--lg-fg-rgb)/0.4)]',
              )}
            >
              {item.key}
            </button>
          ))}
        </div>
      </div>
    </GlassCard>
  );
}