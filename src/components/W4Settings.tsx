import { useState } from 'react';
import { useAppStore, type SpaceId } from '../store/useAppStore';
import { useT } from '../i18n/useT';
import type { MessageKey } from '../i18n';
import { useConfirm } from './ConfirmDialog';
import { RECIPES, buildRecipeSnapshot, diffRecipe, type RecipeId } from '../lib/recipes';
import { THEME_PRESETS, parseThemeTokens, serializeThemeTokens } from '../lib/themes';
import { exportSpaceJSON, parseSpaceImport } from '../lib/spaceIO';
import { supports } from '../lib/compat';
import { cx } from '../lib/format';

const SPACE_OPTIONS: Array<{ id: SpaceId; key: MessageKey }> = [
  { id: 'work', key: 'space.work' },
  { id: 'study', key: 'space.study' },
  { id: 'night', key: 'space.night' },
];

export function SpaceSettings() {
  const tr = useT();
  const spaceId = useAppStore((state) => state.spaceId);
  const accent = useAppStore((state) => state.accent);
  const spaces = useAppStore((state) => state.spaces);
  const widgets = useAppStore((state) => state.widgets);
  const setSpace = useAppStore((state) => state.setSpace);
  const setSpaceAccent = useAppStore((state) => state.setSpaceAccent);
  const enabledCount = (id: SpaceId) => {
    const prefs = id === spaceId ? widgets : spaces[id]?.widgets ?? {};
    return Object.values(prefs).filter((pref) => pref?.enabled).length;
  };
  const currentEmpty = enabledCount(spaceId) === 0;
  return (
    <div data-space-panel="true" className="space-y-2">
      <div className="grid grid-cols-3 gap-2">
        {SPACE_OPTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            data-space-option={item.id}
            aria-pressed={spaceId === item.id}
            onClick={() => {
              setSpace(item.id);
              useAppStore.getState().pushToast({ title: tr('space.switched', { name: tr(item.key) }), tone: 'info' });
            }}
            className={cx(
              'rounded-xl border px-2 py-2 text-[11px] transition-colors',
              spaceId === item.id
                ? 'border-[#E4B863]/[0.55] bg-white/[0.14] text-[rgb(var(--lg-fg-rgb))]'
                : 'border-white/[0.1] bg-white/[0.04] text-[rgb(var(--lg-fg-rgb)/0.68)] hover:bg-white/[0.09]',
            )}
          >
            <span className="block font-medium">{tr(item.key)}</span>
            <span className="mt-0.5 block text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.5)]">×{enabledCount(item.id)}</span>
          </button>
        ))}
      </div>
      <p data-space-current={spaceId} className="text-[11px] text-[rgb(var(--lg-fg-rgb)/0.68)]">
        {tr('space.current', { name: tr(SPACE_OPTIONS.find((item) => item.id === spaceId)?.key ?? 'space.work') })}
      </p>
      {currentEmpty && <p data-space-empty="true" className="text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.52)]">{tr('space.emptyHint')}</p>}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[12px] text-[rgb(var(--lg-fg-rgb)/0.82)]">{tr('space.accent')}</p>
          <p className="text-[10px] text-[rgb(var(--lg-fg-rgb)/0.5)]">{tr('space.accentHint')}</p>
        </div>
        <input
          type="color"
          data-space-accent="true"
          aria-label={tr('space.accent')}
          value={accent}
          onChange={(event) => setSpaceAccent(event.target.value)}
          className="h-8 w-12 rounded-lg border border-white/[0.16] bg-transparent"
        />
      </div>
      <p className="text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.5)]">{tr('space.shortcutHint')}</p>
    </div>
  );
}

export function RecipeSettings() {
  const tr = useT();
  const widgets = useAppStore((state) => state.widgets);
  const pages = useAppStore((state) => state.pages);
  const applySpaceSnapshot = useAppStore((state) => state.applySpaceSnapshot);
  const pushToast = useAppStore((state) => state.pushToast);
  const { ask, dialog } = useConfirm();

  const apply = async (id: RecipeId, labelKey: MessageKey) => {
    const diff = diffRecipe(id, widgets, pages);
    const confirmed = await ask({
      title: tr('recipe.previewTitle', { name: tr(labelKey) }),
      description: tr('recipe.previewBody', {
        added: diff.added,
        removed: diff.removed,
        moved: diff.moved,
      }),
      confirmLabel: tr('recipe.applyLabel'),
      tone: 'caution',
    });
    if (!confirmed) return;
    const snapshot = buildRecipeSnapshot(id);
    applySpaceSnapshot(snapshot);
    window.setTimeout(() => window.dispatchEvent(new Event('lg:reflow-now')), 60);
    pushToast({ title: tr('recipe.applied', { name: tr(labelKey) }), tone: 'ok' });
  };

  return (
    <div data-recipe-panel="true" className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {RECIPES.map((recipe) => (
          <button
            key={recipe.id}
            type="button"
            data-recipe-btn={recipe.id}
            onClick={() => void apply(recipe.id, recipe.labelKey)}
            className="rounded-xl border border-white/[0.12] bg-white/[0.05] px-2.5 py-2 text-left text-[11.5px] text-[rgb(var(--lg-fg-rgb)/0.85)] hover:bg-white/[0.12]"
          >
            <span className="block font-medium">{tr(recipe.labelKey)}</span>
            <span className="mt-0.5 block text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.5)]">
              ×{recipe.ids.length} · {tr('recipe.apply')}
            </span>
          </button>
        ))}
      </div>
      {dialog}
    </div>
  );
}

export function ThemeSettings() {
  const tr = useT();
  const theme = useAppStore((state) => state.theme);
  const themeTokens = useAppStore((state) => state.themeTokens);
  const setTheme = useAppStore((state) => state.setTheme);
  const setThemeTokens = useAppStore((state) => state.setThemeTokens);
  const pushToast = useAppStore((state) => state.pushToast);
  const [tokenText, setTokenText] = useState(() => serializeThemeTokens(theme, themeTokens));

  const exportTokens = () => {
    const text = serializeThemeTokens(theme, themeTokens);
    setTokenText(text);
    pushToast({ title: tr('theme.exported'), tone: 'ok' });
  };
  const importTokens = () => {
    const parsed = parseThemeTokens(tokenText);
    if (!parsed) {
      pushToast({ title: tr('theme.importFailed'), tone: 'error' });
      return;
    }
    setTheme(parsed.theme);
    setThemeTokens(parsed.tokens);
    pushToast({ title: tr('theme.imported'), tone: 'ok' });
  };

  return (
    <div data-theme-panel="true" className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {THEME_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            data-theme-preset={preset.id}
            aria-pressed={theme === preset.id}
            onClick={() => {
              setTheme(preset.id);
              setThemeTokens(null);
              setTokenText(serializeThemeTokens(preset.id, null));
            }}
            className={cx(
              'flex items-center gap-2 rounded-xl border px-2 py-2 text-[11px] transition-colors',
              theme === preset.id
                ? 'border-[#E4B863]/[0.55] bg-white/[0.14] text-[rgb(var(--lg-fg-rgb))]'
                : 'border-white/[0.1] bg-white/[0.04] text-[rgb(var(--lg-fg-rgb)/0.7)] hover:bg-white/[0.09]',
            )}
          >
            <span
              className="h-5 w-5 shrink-0 rounded-full border border-white/20"
              style={{ background: `linear-gradient(135deg, ${preset.tokens.ink}, ${preset.tokens.accent})` }}
            />
            <span className="truncate">{tr(preset.labelKey)}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-theme-export="true"
          onClick={exportTokens}
          className="rounded-full border border-white/[0.14] bg-white/[0.06] px-3 py-1.5 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.8)] hover:bg-white/[0.12]"
        >
          {tr('theme.export')}
        </button>
        <button
          type="button"
          data-theme-import="true"
          onClick={importTokens}
          className="rounded-full border border-white/[0.14] bg-white/[0.06] px-3 py-1.5 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.8)] hover:bg-white/[0.12]"
        >
          {tr('theme.import')}
        </button>
      </div>
      <textarea
        data-theme-tokens="true"
        aria-label={tr('theme.tokensLabel')}
        value={tokenText}
        onChange={(event) => setTokenText(event.target.value)}
        rows={2}
        spellCheck={false}
        className="w-full rounded-xl border border-white/[0.12] bg-black/20 p-2 font-mono text-[10px] text-[rgb(var(--lg-fg-rgb)/0.8)]"
      />
    </div>
  );
}

export function SamplingSettings() {
  const tr = useT();
  const bg = useAppStore((state) => state.bg);
  const accent = useAppStore((state) => state.accent);
  const prefersContrast = supports.prefersContrast();
  const top = bg.topLuminance ?? bg.luminance;
  const bottom = bg.bottomLuminance ?? bg.luminance;
  return (
    <div data-sampling-panel="true" className="space-y-2 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.72)]">
      <p className="text-[11.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.62)]">{tr('sampling.hint')}</p>
      <p>{tr('sampling.throttle')}</p>
      <p data-sampling-top={top.toFixed(2)}>{tr('sampling.top', { value: top.toFixed(2) })}</p>
      <p data-sampling-bottom={bottom.toFixed(2)}>{tr('sampling.bottom', { value: bottom.toFixed(2) })}</p>
      <p data-sampling-accent={bg.accent ?? accent}>{tr('sampling.accent', { value: bg.accent ?? accent })}</p>
      <p data-sampling-contrast={prefersContrast ? 'more' : 'no-preference'}>
        {tr('sampling.contrast', { value: prefersContrast ? tr('sampling.on') : tr('sampling.off') })}
      </p>
      <p className="text-[10px] text-[rgb(var(--lg-fg-rgb)/0.48)]">{tr('sampling.capabilityMissing')}</p>
    </div>
  );
}

export function ZenSettings() {
  const tr = useT();
  const zen = useAppStore((state) => state.zen);
  const toggleZen = useAppStore((state) => state.toggleZen);
  return (
    <div data-zen-panel="true" className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[12.5px] text-[rgb(var(--lg-fg-rgb)/0.85)]">{tr('zen.title')}</p>
        <p className="mt-0.5 text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.6)]">{tr('zen.sectionHint')}</p>
      </div>
      <button
        type="button"
        data-zen-toggle="true"
        aria-pressed={zen}
        onClick={toggleZen}
        className={cx(
          'shrink-0 rounded-full border px-3 py-1.5 text-[11px]',
          zen ? 'border-[#E4B863]/[0.55] bg-[#E4B863]/[0.2] text-[#F3DCA8]' : 'border-white/[0.14] bg-white/[0.06] text-[rgb(var(--lg-fg-rgb)/0.75)]',
        )}
      >
        {tr('zen.toggle')}
      </button>
    </div>
  );
}

export function CarouselSettingsPanel() {
  const tr = useT();
  const carousel = useAppStore((state) => state.bg.carousel);
  const setCarousel = useAppStore((state) => state.setCarousel);
  return (
    <div data-carousel-panel="true" className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[12px] text-[rgb(var(--lg-fg-rgb)/0.82)]">{tr('carousel.enable')}</span>
        <button
          type="button"
          role="switch"
          data-carousel-enabled="true"
          aria-checked={carousel.enabled}
          aria-label={tr('carousel.enable')}
          onClick={() => setCarousel({ enabled: !carousel.enabled })}
          className={cx(
            'h-6 w-11 rounded-full border px-0.5 text-left transition-colors',
            carousel.enabled ? 'border-[#E4B863]/[0.55] bg-[#E4B863]/[0.25]' : 'border-white/[0.14] bg-black/25',
          )}
        >
          <span className={cx('block h-4 w-4 rounded-full bg-white/80 transition-transform', carousel.enabled && 'translate-x-5')} />
        </button>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[12px] text-[rgb(var(--lg-fg-rgb)/0.82)]">{tr('carousel.order')}</span>
        <div className="flex gap-1">
          {(['seq', 'random'] as const).map((order) => (
            <button
              key={order}
              type="button"
              data-carousel-order={order}
              aria-pressed={carousel.order === order}
              onClick={() => setCarousel({ order })}
              className={cx(
                'rounded-full border px-2.5 py-1 text-[10.5px]',
                carousel.order === order ? 'border-[#E4B863]/[0.55] bg-white/[0.14]' : 'border-white/[0.1] bg-white/[0.04]',
              )}
            >
              {tr(order === 'seq' ? 'carousel.seq' : 'carousel.random')}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[12px] text-[rgb(var(--lg-fg-rgb)/0.82)]">{tr('carousel.interval')}</span>
        <div className="flex gap-1">
          {([5, 15, 30, 60] as const).map((minutes) => (
            <button
              key={minutes}
              type="button"
              data-carousel-interval={minutes}
              aria-pressed={carousel.intervalMin === minutes}
              onClick={() => setCarousel({ intervalMin: minutes })}
              className={cx(
                'rounded-full border px-2 py-1 text-[10px]',
                carousel.intervalMin === minutes ? 'border-[#E4B863]/[0.55] bg-white/[0.14]' : 'border-white/[0.1] bg-white/[0.04]',
              )}
            >
              {tr('carousel.minutes', { n: minutes })}
            </button>
          ))}
        </div>
      </div>
      <p className="text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.46)]">{tr('carousel.note')}</p>
    </div>
  );
}

export function SpaceIOSettings() {
  const tr = useT();
  const importSpace = useAppStore((state) => state.importSpace);
  const pushToast = useAppStore((state) => state.pushToast);
  const { ask, dialog } = useConfirm();
  const [json, setJson] = useState('');

  const exportCurrent = () => {
    const text = exportSpaceJSON(useAppStore.getState());
    setJson(text);
    pushToast({ title: tr('spaceIO.exported'), tone: 'ok' });
  };
  const importCurrent = async () => {
    const parsed = parseSpaceImport(json);
    if (!parsed) {
      pushToast({ title: tr('spaceIO.invalid'), tone: 'error' });
      return;
    }
    const confirmed = await ask({
      title: tr('spaceIO.confirmTitle'),
      description: tr('spaceIO.confirmBody'),
      confirmLabel: tr('spaceIO.importBtn'),
      tone: 'caution',
    });
    if (!confirmed) return;
    importSpace(parsed);
    window.setTimeout(() => window.dispatchEvent(new Event('lg:reflow-now')), 60);
    pushToast({ title: tr('spaceIO.imported'), tone: 'ok' });
  };

  return (
    <div data-spaceio-panel="true" className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-space-export="true"
          onClick={exportCurrent}
          className="rounded-full border border-white/[0.14] bg-white/[0.06] px-3 py-1.5 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.8)] hover:bg-white/[0.12]"
        >
          {tr('spaceIO.export')}
        </button>
        <button
          type="button"
          data-space-import-btn="true"
          onClick={() => void importCurrent()}
          className="rounded-full border border-white/[0.14] bg-white/[0.06] px-3 py-1.5 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.8)] hover:bg-white/[0.12]"
        >
          {tr('spaceIO.import')}
        </button>
      </div>
      <textarea
        data-space-json="true"
        aria-label={tr('spaceIO.jsonLabel')}
        value={json}
        onChange={(event) => setJson(event.target.value)}
        rows={4}
        spellCheck={false}
        placeholder={tr('spaceIO.jsonLabel')}
        className="w-full rounded-xl border border-white/[0.12] bg-black/20 p-2 font-mono text-[10px] text-[rgb(var(--lg-fg-rgb)/0.8)]"
      />
      {dialog}
    </div>
  );
}