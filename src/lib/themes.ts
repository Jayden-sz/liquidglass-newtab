/** W4 C3-2：四套主题预设与主题令牌导入/导出（纯本地，无运行时依赖） */
export type ThemeTokenKey = 'ink' | 'inkDeep' | 'accent' | 'accentBright';
export type ThemeTokenMap = Record<ThemeTokenKey, string>;
export type ThemePresetId = 'default' | 'gold-noir' | 'paper' | 'graphite' | 'frost';

export interface ThemePreset {
  id: ThemePresetId;
  labelKey:
    | 'theme.default'
    | 'theme.goldNoir'
    | 'theme.paper'
    | 'theme.graphite'
    | 'theme.frost';
  tokens: ThemeTokenMap;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'default',
    labelKey: 'theme.default',
    tokens: { ink: '#0B1322', inkDeep: '#060A13', accent: '#E4B863', accentBright: '#F3DCA8' },
  },
  {
    id: 'gold-noir',
    labelKey: 'theme.goldNoir',
    tokens: { ink: '#120D0A', inkDeep: '#070504', accent: '#D8B25C', accentBright: '#F1D9A1' },
  },
  {
    id: 'paper',
    labelKey: 'theme.paper',
    tokens: { ink: '#211B14', inkDeep: '#120E0A', accent: '#D8B77A', accentBright: '#F0D9AC' },
  },
  {
    id: 'graphite',
    labelKey: 'theme.graphite',
    tokens: { ink: '#141619', inkDeep: '#090A0C', accent: '#AEB7C4', accentBright: '#D8DEE7' },
  },
  {
    id: 'frost',
    labelKey: 'theme.frost',
    tokens: { ink: '#0B1620', inkDeep: '#050C13', accent: '#8EC5E8', accentBright: '#C7E6F8' },
  },
];

export function themeById(id: ThemePresetId): ThemePreset {
  return THEME_PRESETS.find((item) => item.id === id) ?? THEME_PRESETS[0];
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export function isValidTokens(value: unknown): value is ThemeTokenMap {
  if (!value || typeof value !== 'object') return false;
  const raw = value as Record<string, unknown>;
  return (['ink', 'inkDeep', 'accent', 'accentBright'] as ThemeTokenKey[]).every(
    (key) => typeof raw[key] === 'string' && HEX.test(raw[key] as string),
  );
}

export function serializeThemeTokens(theme: ThemePresetId, tokens: ThemeTokenMap | null): string {
  const preset = themeById(theme);
  return JSON.stringify({ schema: 'lg-theme-v1', theme, tokens: tokens ?? preset.tokens }, null, 2);
}

export function parseThemeTokens(text: string): { theme: ThemePresetId; tokens: ThemeTokenMap } | null {
  try {
    const raw = JSON.parse(text) as unknown;
    if (!raw || typeof raw !== 'object') return null;
    const item = raw as Record<string, unknown>;
    const isPreset = THEME_PRESETS.some((preset) => preset.id === item.theme);
    const theme = isPreset ? (item.theme as ThemePresetId) : 'default';
    const tokensSource = item.tokens ?? raw;
    if (!isValidTokens(tokensSource)) return null;
    return { theme, tokens: { ...tokensSource } };
  } catch {
    return null;
  }
}