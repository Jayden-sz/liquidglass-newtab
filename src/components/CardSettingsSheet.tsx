import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAppStore } from '../store/useAppStore';
import { findWidget } from '../widgets/registry';
import { isDuplicateWidget, widgetKind } from '../lib/widgets';
import { cx } from '../lib/format';
import { spring, useTransition } from '../hooks/useMotion';
import { CardNote, CardRow, CardSection, CardToggle } from './card-settings/ui';
import { CardSettingsDirtyProvider } from './card-settings/dirty';
import { useConfirm } from './ConfirmDialog';
import { HistoryButtons } from './HistoryButtons';
import { WeatherCardSettings } from './card-settings/WeatherCardSettings';
import { DeepSeekCardSettings } from './card-settings/DeepSeekCardSettings';
import { BilibiliCardSettings } from './card-settings/BilibiliCardSettings';
import { QuickLaunchCardSettings } from './card-settings/QuickLaunchCardSettings';
import { ClockCardSettings } from './card-settings/ClockCardSettings';
import { CalendarCardSettings } from './card-settings/CalendarCardSettings';

const RADIUS_OPTIONS: Array<{ value: number | null; label: string }> = [
  { value: null, label: '默认' },
  { value: 0, label: '0' },
  { value: 12, label: '12' },
  { value: 20, label: '20' },
  { value: 28, label: '28' },
];

/** 按卡片类型挂上专属设置；没有专属项的卡只留通用外形与一句说明 */
function SpecificCardSettings({ id, kind }: { id: string; kind: string }) {
  switch (kind) {
    case 'weather':
      return <WeatherCardSettings />;
    case 'deepseek':
      return <DeepSeekCardSettings />;
    case 'bilibili':
      return <BilibiliCardSettings />;
    case 'quicklaunch':
      return <QuickLaunchCardSettings />;
    case 'clock':
      return <ClockCardSettings id={id} />;
    case 'calendar':
      return <CalendarCardSettings id={id} />;
    default:
      return (
        <CardSection title="内容设置" hint="这张卡没有额外的内容项，上面的外形设置会直接生效。">
          <CardNote>
            圆角、玻璃浓度和边框都只作用于这一张卡片；副本会从默认外形开始，不会继承原卡。
          </CardNote>
        </CardSection>
      );
  }
}

/**
 * 单张卡片的详细设置抽屉。
 * 从编辑模式的「更多详细设置」打开；外形项对所有卡生效，内容项按卡片类型挂载。
 */
export function CardSettingsSheet() {
  const open = useAppStore((state) => state.cardSettingsOpen);
  const selectedCardId = useAppStore((state) => state.selectedCardId);
  const close = useAppStore((state) => state.closeCardSettings);
  const options = useAppStore((state) => (selectedCardId ? state.cardOptions[selectedCardId] : undefined));
  const setCardOptions = useAppStore((state) => state.setCardOptions);
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<Element | null>(null);
  const [dirty, setDirty] = useState(false);
  const { ask, dialog: confirmDialog } = useConfirm();
  const t = useTransition(spring);

  const requestClose = useCallback(() => {
    if (!dirty) {
      close();
      return;
    }
    void ask({
      title: '还有没应用的修改',
      description: '刚才输入的城市、Key 或快捷入口草稿还没保存，直接关闭会丢掉。已经点过「应用」或离开输入框的内容不受影响。',
      confirmLabel: '仍然关闭',
      cancelLabel: '继续编辑',
      tone: 'caution',
    }).then((confirmed) => {
      if (confirmed) close();
    });
  }, [ask, close, dirty]);

  const meta = selectedCardId ? findWidget(widgetKind(selectedCardId)) : null;
  const duplicate = selectedCardId ? isDuplicateWidget(selectedCardId) : false;
  const radius = options?.radius ?? null;
  const glassPercent = Math.round((options?.glass ?? 1) * 100);
  const border = options?.border === true;

  // 只在开关时接管/归还焦点；草稿输入导致 dirty 变化时不能重置焦点
  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement;
    const timer = window.setTimeout(() => panelRef.current?.focus(), 60);
    return () => {
      window.clearTimeout(timer);
      if (openerRef.current instanceof HTMLElement) openerRef.current.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') requestClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, requestClose]);

  useEffect(() => {
    if (!open) setDirty(false);
  }, [open]);

  return (
    <>
      <AnimatePresence>
      {open && selectedCardId && meta && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24 }}
            onClick={requestClose}
            className="fixed inset-0 z-[70] bg-[#04070E]/[0.5] backdrop-blur-[5px]"
            style={{ position: 'fixed' }}
            aria-hidden="true"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="lg-card-settings-title"
            tabIndex={-1}
            ref={panelRef}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={t}
            className="glass lg-panel fixed right-0 top-0 z-[80] flex h-full w-[min(420px,94vw)] flex-col rounded-l-[26px] rounded-r-none border-y-0 border-r-0 focus:outline-none"
            style={{ position: 'fixed' }}
          >
            <header className="relative flex items-center gap-3 px-5 pb-4 pt-5">
              <span
                aria-hidden="true"
                className="absolute left-0 top-5 h-9 w-[2px] rounded-r-full bg-gradient-to-b from-[#F3DCA8] to-[#E4B863]/[0.2]"
              />
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-[#E4B863]/[0.25] bg-[#E4B863]/[0.12] text-[15px] font-semibold text-[#F3DCA8]">
                {meta.label.slice(0, 1)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[9px] tracking-[0.24em] text-[rgb(var(--lg-fg-rgb)/0.38)]">单卡设置</p>
                <h2 id="lg-card-settings-title" className="truncate text-[15px] font-semibold text-[rgb(var(--lg-fg-rgb))]">
                  {meta.label}
                  {duplicate && <span className="ml-1.5 text-[10px] font-normal text-[#F3DCA8]/[0.8]">副本</span>}
                </h2>
              </div>
              <HistoryButtons className="mr-0.5 text-[rgb(var(--lg-fg-rgb)/0.62)]" />
              <button
                type="button"
                onClick={requestClose}
                aria-label="关闭卡片设置"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-white/[0.12] bg-white/[0.08] text-[13px] text-[rgb(var(--lg-fg-rgb)/0.7)] transition-colors duration-300 hover:bg-white/[0.16] hover:text-[rgb(var(--lg-fg-rgb))]"
              >
                ×
              </button>
            </header>

            <div className="mx-5 mb-3 rounded-2xl border border-white/[0.1] bg-white/[0.04] px-3 py-2.5">
              <p className="text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.5)]">
                只改这一张卡片。改完后点编辑条上的「完成」，回到首页就能看到。
              </p>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pb-8">
              <CardSection title="外形" hint="给这张卡单独调圆角、玻璃浓度和边框，不动全局主题。">
                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-[12px] text-[rgb(var(--lg-fg-rgb)/0.82)]">圆角</p>
                    <span className="tnum text-[10px] text-[rgb(var(--lg-fg-rgb)/0.42)]">
                      {radius == null ? '跟随主题' : `${radius}px`}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-1">
                    {RADIUS_OPTIONS.map((option) => {
                      const active = radius === option.value;
                      return (
                        <button
                          key={option.label}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setCardOptions(selectedCardId, { radius: option.value ?? undefined })}
                          className={cx(
                            'relative flex-1 rounded-full border py-1 text-[10px] transition-colors duration-300',
                            active
                              ? 'border-[#E4B863]/[0.45] text-[#F3DCA8]'
                              : 'border-white/[0.1] text-[rgb(var(--lg-fg-rgb)/0.5)] hover:border-white/[0.2] hover:text-[rgb(var(--lg-fg-rgb)/0.8)]',
                          )}
                        >
                          {active && (
                            <motion.span
                              layoutId="lg-card-radius"
                              transition={t}
                              className="absolute inset-0 rounded-full bg-[#E4B863]/[0.16]"
                              aria-hidden="true"
                            />
                          )}
                          <span className="relative">{option.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-[12px] text-[rgb(var(--lg-fg-rgb)/0.82)]">玻璃浓度</p>
                    <span className="tnum text-[10px] text-[rgb(var(--lg-fg-rgb)/0.42)]">{glassPercent}%</span>
                  </div>
                  <input
                    type="range"
                    min={35}
                    max={160}
                    step={5}
                    value={glassPercent}
                    aria-label="卡片玻璃浓度"
                    onChange={(event) => setCardOptions(selectedCardId, { glass: Number(event.target.value) / 100 })}
                    className="mt-2"
                  />
                  <p className="mt-1 text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.35)]">越往右越实，文字对比更稳；越往左越透。</p>
                </div>

                <CardRow label="显示 1px 玻璃描边" hint="默认没有描边；打开后给这张卡加一圈细边，不影响玻璃底色">
                  <CardToggle
                    checked={border}
                    onChange={(value) => setCardOptions(selectedCardId, { border: value })}
                    label="显示卡片玻璃边框"
                  />
                </CardRow>

                <button
                  type="button"
                  onClick={() => {
                    setCardOptions(selectedCardId, { radius: undefined, glass: undefined, border: undefined });
                  }}
                  className="w-full rounded-lg border border-white/[0.12] py-1.5 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.55)] transition-colors duration-300 hover:bg-white/[0.08] hover:text-[rgb(var(--lg-fg-rgb)/0.85)]"
                >
                  恢复这张卡的外形默认
                </button>
              </CardSection>

              <CardSettingsDirtyProvider onDirtyChange={setDirty}>
                <SpecificCardSettings id={selectedCardId} kind={widgetKind(selectedCardId)} />
              </CardSettingsDirtyProvider>
            </div>
          </motion.div>
        </>
      )}
      </AnimatePresence>
      {confirmDialog}
    </>
  );
}