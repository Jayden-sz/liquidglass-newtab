/** W4：单空间 JSON 导入/导出（布局 + 卡片 + 设置；默认剔除资产与 API Key） */
import type { AppSettings, CardOptionsMap, SpaceBackground, SpaceId, WidgetPrefs } from '../store/useAppStore';

export interface SpaceExportSettings {
  text: AppSettings['text'];
  effects: AppSettings['effects'];
  cardTools: AppSettings['cardTools'];
  widgetText: Record<string, string>;
  cardOptions: CardOptionsMap;
  quick: AppSettings['quick'];
  quickFolders: AppSettings['quickFolders'];
  notes: AppSettings['notes'];
  todo: AppSettings['todo'];
  countdowns: AppSettings['countdowns'];
  habits: AppSettings['habits'];
  focus: AppSettings['focus'];
  weather: Omit<AppSettings['weather'], 'lat' | 'lon'>;
  deepseek: { mode: AppSettings['deepseek']['mode']; baseUrl: string };
}

export interface SpaceExport {
  schema: 'lg-space-v1';
  spaceId: SpaceId;
  name: string;
  exportedAt: number;
  layout: {
    widgets: WidgetPrefs;
    pages: Record<string, number>;
    activePage: number;
    accent: string;
    bg: SpaceBackground;
  };
  settings: SpaceExportSettings;
}

export function buildSpaceExport(state: AppSettings): SpaceExport {
  const layoutBg: SpaceBackground = {
    mode: state.bg.mode,
    imageId: state.bg.imageId,
    videoId: state.bg.videoId,
    luminance: state.bg.luminance,
    videoName: null,
    videoPoster: null,
    videoLuminance: state.bg.videoLuminance,
    dim: state.bg.dim,
    grain: state.bg.grain,
    autoAdapt: state.bg.autoAdapt,
    blurOverride: state.bg.blurOverride,
  };
  return {
    schema: 'lg-space-v1',
    spaceId: state.spaceId,
    name: state.spaceId,
    exportedAt: Date.now(),
    layout: {
      widgets: state.widgets,
      pages: state.pages,
      activePage: state.activePage,
      accent: state.accent,
      bg: layoutBg,
    },
    settings: {
      text: state.text,
      effects: state.effects,
      cardTools: state.cardTools,
      widgetText: state.widgetText,
      cardOptions: state.cardOptions,
      quick: state.quick,
      quickFolders: state.quickFolders,
      notes: state.notes,
      todo: state.todo,
      countdowns: state.countdowns,
      habits: state.habits,
      focus: state.focus,
      weather: {
        useGeo: state.weather.useGeo,
        city: state.weather.city,
        label: state.weather.label,
      },
      // 明确不导出 API Key
      deepseek: { mode: state.deepseek.mode, baseUrl: state.deepseek.baseUrl },
    },
  };
}

export function exportSpaceJSON(state: AppSettings): string {
  return JSON.stringify(buildSpaceExport(state), (key, value) => {
    if (key === 'apiKey') return undefined;
    return value;
  }, 2);
}

export function parseSpaceImport(text: string): SpaceExport | null {
  try {
    const raw = JSON.parse(text) as unknown;
    if (!raw || typeof raw !== 'object') return null;
    const item = raw as Record<string, unknown>;
    if (item.schema !== 'lg-space-v1') return null;
    const layout = item.layout as Record<string, unknown> | undefined;
    if (!layout || typeof layout !== 'object' || !layout.widgets || typeof layout.widgets !== 'object') return null;
    const unsafeKeys = new Set(['__proto__', 'prototype', 'constructor']);
    const pagesRaw = layout.pages && typeof layout.pages === 'object' ? (layout.pages as Record<string, unknown>) : {};
    const pages: Record<string, number> = {};
    Object.entries(pagesRaw).forEach(([key, value]) => {
      if (key && !unsafeKeys.has(key) && typeof value === 'number' && Number.isFinite(value)) {
        pages[key.slice(0, 64)] = Math.max(0, Math.floor(value));
      }
    });
    const widgetsRaw = layout.widgets as Record<string, unknown>;
    const widgets: WidgetPrefs = {};
    Object.entries(widgetsRaw).forEach(([id, value]) => {
      if (!id || unsafeKeys.has(id) || !value || typeof value !== 'object') return;
      const pref = value as Record<string, unknown>;
      if (typeof pref.x !== 'number' || typeof pref.y !== 'number' || !Number.isFinite(pref.x) || !Number.isFinite(pref.y)) return;
      widgets[id] = {
        enabled: pref.enabled !== false,
        x: Math.min(0.98, Math.max(0.02, pref.x)),
        y: Math.min(0.96, Math.max(0.04, pref.y)),
        ...(typeof pref.w === 'number' && Number.isFinite(pref.w) && pref.w > 0 ? { w: Math.round(pref.w) } : {}),
        ...(typeof pref.h === 'number' && Number.isFinite(pref.h) && pref.h > 0 ? { h: Math.round(pref.h) } : {}),
        ...(typeof pref.span === 'number' && [2, 3, 4, 6].includes(pref.span) ? { span: pref.span } : {}),
        ...(pref.manualSize === true ? { manualSize: true } : {}),
      };
    });
    const bgRaw = layout.bg && typeof layout.bg === 'object' ? (layout.bg as Record<string, unknown>) : {};
    const finiteOr = (value: unknown, fallback: number): number =>
      typeof value === 'number' && Number.isFinite(value) ? value : fallback;
    const settingsRaw =
      item.settings && typeof item.settings === 'object' && !Array.isArray(item.settings)
        ? (item.settings as Record<string, unknown>)
        : {};
    const exported = item as unknown as SpaceExport;
    return {
      schema: 'lg-space-v1',
      spaceId: item.spaceId === 'study' || item.spaceId === 'night' ? item.spaceId : 'work',
      name: typeof item.name === 'string' ? item.name.slice(0, 40) : 'space',
      exportedAt: typeof item.exportedAt === 'number' ? item.exportedAt : Date.now(),
      layout: {
        widgets,
        pages,
        activePage: typeof layout.activePage === 'number' && Number.isFinite(layout.activePage) ? Math.max(0, Math.floor(layout.activePage)) : 0,
        accent: typeof layout.accent === 'string' && /^#[0-9a-f]{6}$/i.test(layout.accent) ? layout.accent : '#E4B863',
        bg: {
          mode: ['mesh', 'image', 'video'].includes(String(bgRaw.mode)) ? (bgRaw.mode as SpaceBackground['mode']) : 'mesh',
          imageId: typeof bgRaw.imageId === 'string' ? bgRaw.imageId : null,
          videoId: typeof bgRaw.videoId === 'string' ? bgRaw.videoId : null,
          luminance: Math.min(1, Math.max(0, finiteOr(bgRaw.luminance, 0.16))),
          videoName: null,
          videoPoster: null,
          videoLuminance: Math.min(1, Math.max(0, finiteOr(bgRaw.videoLuminance, 0.16))),
          dim: Math.min(1, Math.max(0, finiteOr(bgRaw.dim, 0.12))),
          grain: Math.min(1, Math.max(0, finiteOr(bgRaw.grain, 0.025))),
          autoAdapt: bgRaw.autoAdapt !== false,
          blurOverride: typeof bgRaw.blurOverride === 'number' && Number.isFinite(bgRaw.blurOverride)
            ? Math.min(60, Math.max(0, bgRaw.blurOverride))
            : null,
        },
      },
      settings: {
        ...exported.settings,
        deepseek: {
          mode: settingsRaw.deepseek && (settingsRaw.deepseek as Record<string, unknown>).mode === 'live' ? 'live' : 'demo',
          baseUrl:
            settingsRaw.deepseek && typeof (settingsRaw.deepseek as Record<string, unknown>).baseUrl === 'string'
              ? String((settingsRaw.deepseek as Record<string, unknown>).baseUrl).slice(0, 200)
              : 'https://api.deepseek.com',
        },
      },
    };
  } catch {
    return null;
  }
}