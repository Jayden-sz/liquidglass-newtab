import { useState } from 'react';
import { motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';
import { cx } from '../lib/format';

type Op = '+' | '-' | '×' | '÷';

const KEYS: Array<Array<{ label: string; kind: 'num' | 'op' | 'fn'; key?: string }>> = [
  [{ label: 'AC', kind: 'fn', key: 'clear' }, { label: '±', kind: 'fn', key: 'sign' }, { label: '%', kind: 'fn', key: 'percent' }, { label: '÷', kind: 'op' }],
  [{ label: '7', kind: 'num' }, { label: '8', kind: 'num' }, { label: '9', kind: 'num' }, { label: '×', kind: 'op' }],
  [{ label: '4', kind: 'num' }, { label: '5', kind: 'num' }, { label: '6', kind: 'num' }, { label: '−', kind: 'op' }],
  [{ label: '1', kind: 'num' }, { label: '2', kind: 'num' }, { label: '3', kind: 'num' }, { label: '+', kind: 'op' }],
  [{ label: '0', kind: 'num', key: 'wide' }, { label: '.', kind: 'num' }, { label: '=', kind: 'op', key: 'equals' }],
];

const toOp = (label: string): Op => (label === '−' ? '-' : label === '×' ? '×' : label === '÷' ? '÷' : '+');

const apply = (a: number, b: number, op: Op): number => {
  switch (op) {
    case '+':
      return a + b;
    case '-':
      return a - b;
    case '×':
      return a * b;
    case '÷':
      return b === 0 ? Number.NaN : a / b;
  }
};

const format = (value: number): string => {
  if (!Number.isFinite(value)) return '错误';
  const rounded = Math.round(value * 1e10) / 1e10;
  if (Math.abs(rounded) >= 1e12) return rounded.toExponential(5);
  const text = String(rounded);
  return text.length > 13 ? rounded.toPrecision(10).replace(/0+$/, '').replace(/\.$/, '') : text;
};

/** 计算器：即时结算，适合随手算一个数；显示区做了逐位滚动的轻动效 */
export function CalcWidget() {
  const [display, setDisplay] = useState('0');
  const [acc, setAcc] = useState<number | null>(null);
  const [op, setOp] = useState<Op | null>(null);
  const [fresh, setFresh] = useState(true);
  const [ghost, setGhost] = useState('');
  const ok = useMotionOK();
  const t = useTransition(spring);

  const inputDigit = (digit: string) => {
    if (fresh) {
      setDisplay(digit);
      setFresh(false);
      return;
    }
    if (display.replace(/[-.]/g, '').length >= 12) return;
    setDisplay(display === '0' ? digit : `${display}${digit}`);
  };

  const inputDot = () => {
    if (fresh) {
      setDisplay('0.');
      setFresh(false);
      return;
    }
    if (!display.includes('.')) setDisplay(`${display}.`);
  };

  const chooseOp = (next: Op) => {
    const current = Number(display);
    if (acc !== null && op && !fresh) {
      const result = apply(acc, current, op);
      setAcc(result);
      setDisplay(format(result));
      setGhost(`${format(result)} ${next}`);
    } else {
      setAcc(Number.isFinite(current) ? current : 0);
      setGhost(`${display} ${next}`);
    }
    setOp(next);
    setFresh(true);
  };

  const equals = () => {
    if (acc === null || !op) return;
    const result = apply(acc, Number(display), op);
    setDisplay(format(result));
    setGhost(`${format(acc)} ${op} ${display} =`);
    setAcc(null);
    setOp(null);
    setFresh(true);
  };

  const press = (label: string, kind: 'num' | 'op' | 'fn', key?: string) => {
    if (key === 'clear') {
      setDisplay('0');
      setAcc(null);
      setOp(null);
      setFresh(true);
      setGhost('');
      return;
    }
    if (kind === 'num') {
      if (label === '.') inputDot();
      else inputDigit(label);
      return;
    }
    if (kind === 'op') {
      if (key === 'equals') equals();
      else chooseOp(toOp(label));
      return;
    }
    if (key === 'sign') setDisplay((value) => (value.startsWith('-') ? value.slice(1) : value === '0' ? '0' : `-${value}`));
    if (key === 'percent') setDisplay((value) => format(Number(value) / 100));
  };

  return (
    <GlassCard className="flex h-full w-full flex-col overflow-hidden p-3">
      <div className="flex shrink-0 items-baseline justify-between">
        <p className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Calc</p>
        <p className="max-w-[62%] truncate text-[7.5px] text-[rgb(var(--lg-fg-rgb)/0.3)]">{ghost}</p>
      </div>

      <div className="mt-1 flex min-h-[30px] items-end justify-end overflow-hidden">
        <motion.p
          key={display}
          initial={ok ? { opacity: 0, y: 6 } : { opacity: 1 }}
          animate={{ opacity: 1, y: 0 }}
          transition={t}
          className="tnum max-w-full truncate text-right text-[22px] font-light leading-none tracking-tight text-[rgb(var(--lg-fg-rgb)/0.95)]"
        >
          {display}
        </motion.p>
      </div>

      <div className="mt-1.5 grid min-h-0 flex-1 grid-cols-4 grid-rows-5 gap-[3px]">
        {KEYS.flatMap((row, rowIndex) =>
          row.map((cell, colIndex) => {
            const isWide = cell.key === 'wide';
            return (
              <motion.button
                key={`${rowIndex}-${colIndex}`}
                type="button"
                onClick={() => press(cell.label, cell.kind, cell.key)}
                whileTap={ok ? { scale: 0.94 } : undefined}
                transition={t}
                aria-label={
                  cell.key === 'clear'
                    ? '全部清除'
                    : cell.key === 'sign'
                      ? '正负号'
                      : cell.key === 'percent'
                        ? '百分比'
                        : cell.key === 'equals'
                          ? '等于'
                          : cell.label === '−'
                            ? '减'
                            : cell.label === '×'
                              ? '乘'
                              : cell.label === '÷'
                                ? '除'
                                : cell.label === '+'
                                  ? '加'
                                  : cell.label === '.'
                                    ? '小数点'
                                    : `数字 ${cell.label}`
                }
                className={cx(
                  'grid place-items-center rounded-[9px] text-[12px] leading-none transition-colors duration-200',
                  isWide && 'col-span-2',
                  cell.kind === 'op'
                    ? 'bg-[#E4B863]/[0.2] text-[#F3DCA8] hover:bg-[#E4B863]/[0.3]'
                    : cell.kind === 'fn'
                      ? 'bg-white/[0.1] text-[rgb(var(--lg-fg-rgb)/0.7)] hover:bg-white/[0.16]'
                      : 'bg-white/[0.055] text-[rgb(var(--lg-fg-rgb)/0.88)] hover:bg-white/[0.12]',
                )}
              >
                {cell.label}
              </motion.button>
            );
          }),
        )}
      </div>
    </GlassCard>
  );
}