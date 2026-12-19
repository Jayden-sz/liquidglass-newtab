import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useAppStore } from '../store/useAppStore';
import { spring, useTransition } from '../hooks/useMotion';
import { resolveLocale, translate, type AppLocale } from '../i18n';
import { BACKGROUND_PRESETS, presetById } from '../lib/backgroundPresets';

/** W5 N2 / §4.7：三步首次引导（语言与隐私 → 起始布局与背景预览 → 快捷键与开始）；完成/跳过才写数据 */
export function WelcomeDialog() {
  const seen = useAppStore((state) => state.seenWelcome);
  const currentLocale = useAppStore((state) => state.locale);
  const setLocale = useAppStore((state) => state.setLocale);
  const dismiss = useAppStore((state) => state.dismissWelcome);
  const applyStarterLayout = useAppStore((state) => state.applyStarterLayout);
  const setBackground = useAppStore((state) => state.setBackground);
  const [step, setStep] = useState(1);
  const [lang, setLang] = useState<'auto' | AppLocale>(() => currentLocale);
  const previewLang = resolveLocale(lang);
  const [layout, setLayout] = useState<'minimal' | 'study' | 'developer'>('minimal');
  const [bg, setBg] = useState<string>('gilded-night');
  const previewPreset = presetById(bg) ?? BACKGROUND_PRESETS[0];
  const dialogRef = useRef<HTMLDivElement>(null);
  const transition = useTransition(spring);

  useEffect(() => {
    if (seen) return;
    const focusFirst = () => {
      const root = dialogRef.current;
      if (!root) return;
      const target = root.querySelector<HTMLElement>('[data-onboarding-lang][aria-pressed="true"], [data-onboarding-layout][aria-pressed="true"], [data-onboarding-finish], [data-onboarding-next]');
      (target ?? root.querySelector<HTMLElement>('button'))?.focus();
    };
    const id = window.setTimeout(focusFirst, 30);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
        return;
      }
      if (event.key !== 'Tab') return;
      const root = dialogRef.current;
      if (!root) return;
      const items = [...root.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !root.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [seen, step, dismiss]);

  if (seen) return null;
  const t = (key: Parameters<typeof translate>[1]) => translate(previewLang, key);

  const finish = () => {
    setLocale(lang);
    if (layout !== 'minimal' || useAppStore.getState().onboardingVersion === 0) {
      applyStarterLayout(layout);
    }
    setBackground({ mode: 'mesh', preset: previewPreset.id, luminance: previewPreset.luminance, accent: previewPreset.accent });
    dismiss();
  };

  return (
    <div
      data-onboarding="true"
      data-onboarding-step={step}
      className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto bg-[#04070E]/[0.62] px-4 py-6 backdrop-blur-[10px]"
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="lg-welcome-title"
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={transition}
        className="glass lg-panel relative w-[min(760px,96vw)] overflow-hidden rounded-[26px] p-5 sm:p-7"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-[0.24em] text-[rgb(var(--lg-fg-rgb)/0.5)]">
              {t('onboarding.title')} · {step} / 3
            </p>
            <h2 id="lg-welcome-title" className="mt-1 text-[17px] font-semibold leading-snug text-[rgb(var(--lg-fg-rgb))]">
              {step === 1 ? t('onboarding.step1') : step === 2 ? t('onboarding.step2') : t('onboarding.step3')}
            </h2>
          </div>
          <button
            type="button"
            data-onboarding-skip="true"
            onClick={dismiss}
            className="shrink-0 rounded-full border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.7)] transition-colors hover:bg-white/[0.12] hover:text-[rgb(var(--lg-fg-rgb))]"
          >
            {t('onboarding.skip')}
          </button>
        </div>

        <div className="mt-3 flex gap-1.5" aria-hidden="true">
          {[1, 2, 3].map((n) => (
            <span
              key={n}
              className={`h-1 flex-1 rounded-full transition-colors duration-300 ${n <= step ? 'bg-[#E4B863]' : 'bg-white/[0.14]'}`}
            />
          ))}
        </div>

        <div className="mt-5 min-h-[260px]">
          {step === 1 && (
            <div className="space-y-4" data-onboarding-panel="language">
              <p className="text-[12px] text-[rgb(var(--lg-fg-rgb)/0.68)]">{t('onboarding.langLabel')}</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {(['auto', 'zh-CN', 'en-US'] as const).map((id) => (
                  <button
                    key={id}
                    type="button"
                    data-onboarding-lang={id}
                    aria-pressed={lang === id}
                    onClick={() => setLang(id)}
                    className={`rounded-2xl border px-4 py-3 text-left text-[13px] transition-all duration-300 ${
                      lang === id
                        ? 'border-[#E4B863]/[0.55] bg-[#E4B863]/[0.16] text-[#F3DCA8]'
                        : 'border-white/[0.12] bg-white/[0.05] text-[rgb(var(--lg-fg-rgb)/0.78)] hover:bg-white/[0.1]'
                    }`}
                  >
                    {t(id === 'auto' ? 'onboarding.langAuto' : id === 'zh-CN' ? 'onboarding.langZh' : 'onboarding.langEn')}
                  </button>
                ))}
              </div>
              <div className="rounded-2xl border border-white/[0.1] bg-white/[0.05] p-4 text-[12px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.72)]">
                {t('onboarding.privacy')}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="grid gap-4 sm:grid-cols-[1.05fr_0.95fr]" data-onboarding-panel="layout">
              <div className="space-y-2">
                <p className="text-[12px] text-[rgb(var(--lg-fg-rgb)/0.68)]">{t('onboarding.layoutLabel')}</p>
                {(['minimal', 'study', 'developer'] as const).map((id) => {
                  const label = id === 'minimal' ? t('onboarding.layoutMinimal') : id === 'study' ? t('onboarding.layoutStudy') : t('onboarding.layoutDeveloper');
                  const desc = id === 'minimal' ? t('onboarding.layoutMinimalDesc') : id === 'study' ? t('onboarding.layoutStudyDesc') : t('onboarding.layoutDeveloperDesc');
                  return (
                    <button
                      key={id}
                      type="button"
                      data-onboarding-layout={id}
                      aria-pressed={layout === id}
                      onClick={() => setLayout(id)}
                      className={`block w-full rounded-2xl border px-3.5 py-3 text-left transition-all duration-300 ${
                        layout === id
                          ? 'border-[#E4B863]/[0.55] bg-[#E4B863]/[0.14]'
                          : 'border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.09]'
                      }`}
                    >
                      <span className="block text-[12.5px] font-medium text-[rgb(var(--lg-fg-rgb))]">{label}</span>
                      <span className="mt-0.5 block text-[11px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.6)]">{desc}</span>
                    </button>
                  );
                })}
              </div>
              <div className="space-y-2">
                <p className="text-[12px] text-[rgb(var(--lg-fg-rgb)/0.68)]">{t('onboarding.bgLabel')}</p>
                <div
                  className="relative grid h-[150px] place-items-center overflow-hidden rounded-2xl border border-white/[0.14] transition-all duration-500"
                  style={{ background: previewPreset.base, boxShadow: `inset 0 0 80px ${previewPreset.wells[0]}` }}
                  data-onboarding-bg-preview={bg}
                >
                  <div className="glass absolute top-4 h-8 w-[62%] rounded-full" aria-hidden="true" />
                  <div className="glass mt-10 grid h-[64px] w-[70%] place-items-center rounded-2xl text-[15px] font-semibold tracking-[0.12em] text-white/90">
                    {t('onboarding.preview')}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                  {BACKGROUND_PRESETS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      data-onboarding-bg={item.id}
                      aria-label={item.name[previewLang]}
                      aria-pressed={bg === item.id}
                      title={item.name[previewLang]}
                      onClick={() => setBg(item.id)}
                      className={`h-11 rounded-xl border transition-all duration-300 ${
                        bg === item.id ? 'border-[#F3DCA8] shadow-[0_0_0_2px_rgba(243,220,168,0.25)]' : 'border-white/[0.16] opacity-80 hover:opacity-100'
                      }`}
                      style={{ background: item.base }}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3" data-onboarding-panel="shortcuts">
              <p className="text-[12px] text-[rgb(var(--lg-fg-rgb)/0.68)]">{t('onboarding.shortcuts')}</p>
              <ul className="space-y-2 text-[12px] text-[rgb(var(--lg-fg-rgb)/0.78)]">
                {(['onboarding.shortcutSearch', 'onboarding.shortcutSpace', 'onboarding.shortcutZen', 'onboarding.shortcutEdit'] as const).map((key) => (
                  <li key={key} className="rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-2.5">
                    {t(key)}
                  </li>
                ))}
              </ul>
              <p className="rounded-2xl border border-[#E4B863]/[0.25] bg-[#E4B863]/[0.09] px-3.5 py-3 text-[12px] font-medium text-[#F3DCA8]">
                {t('onboarding.ready')}
              </p>
              <p className="text-[11px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.55)]">{t('onboarding.finishHint')}</p>
            </div>
          )}
        </div>

        <div className="mt-5 flex items-center justify-between gap-2">
          <button
            type="button"
            data-onboarding-back="true"
            disabled={step === 1}
            onClick={() => setStep((value) => Math.max(1, value - 1))}
            className="rounded-full border border-white/[0.14] bg-white/[0.06] px-4 py-2 text-[12px] text-[rgb(var(--lg-fg-rgb)/0.78)] transition-colors hover:bg-white/[0.12] disabled:opacity-35"
          >
            {t('onboarding.prev')}
          </button>
          {step < 3 ? (
            <button
              type="button"
              data-onboarding-next="true"
              onClick={() => setStep((value) => Math.min(3, value + 1))}
              className="rounded-full border border-[#E4B863]/[0.5] bg-[#E4B863]/[0.2] px-5 py-2 text-[12.5px] font-medium text-[#F3DCA8] transition-colors hover:bg-[#E4B863]/[0.3]"
            >
              {t('onboarding.next')}
            </button>
          ) : (
            <button
              type="button"
              data-onboarding-finish="true"
              onClick={finish}
              className="rounded-full border border-[#E4B863]/[0.5] bg-[#E4B863]/[0.22] px-5 py-2 text-[12.5px] font-medium text-[#F3DCA8] transition-colors hover:bg-[#E4B863]/[0.32]"
            >
              {t('onboarding.done')}
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}