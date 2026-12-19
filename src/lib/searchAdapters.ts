/**
 * W5 §4.1：搜索适配器（bang 快捷指令 + 自定义 {q} 模板导入导出 + URL 校验）。
 * 所有 URL 只允许 http/https，模板必须包含 {q}，避免 javascript: / data: 注入。
 */
import type { CustomEngineInput, Engine } from './searchEngines';
import { validateTemplate } from './searchEngines';

export interface BangShortcut {
  bang: string;
  label: string;
  template: string;
}

export const BANG_SHORTCUTS: BangShortcut[] = [
  { bang: 'gh', label: 'GitHub', template: 'https://github.com/search?q={q}' },
  { bang: 'bili', label: 'Bilibili', template: 'https://search.bilibili.com/all?keyword={q}' },
  { bang: 'mdn', label: 'MDN', template: 'https://developer.mozilla.org/en-US/search?q={q}' },
];

export interface ResolvedBang {
  bang: BangShortcut;
  query: string;
  url: string;
}

export function isSafeHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateAdapterTemplate(template: string): string | null {
  const trimmed = template.trim();
  if (!trimmed) return 'empty';
  if (!trimmed.includes('{q}')) return 'missing-q';
  const probe = trimmed.replaceAll('{q}', 'liquidglass');
  if (!isSafeHttpUrl(probe)) return 'bad-url';
  return validateTemplate(trimmed);
}

export function resolveBangInput(input: string): ResolvedBang | null {
  const match = /^!([a-z0-9]+)(?:\s+([\s\S]+))?$/i.exec(input.trim());
  if (!match) return null;
  const bang = BANG_SHORTCUTS.find((item) => item.bang === match[1].toLowerCase());
  if (!bang) return null;
  const query = (match[2] || '').trim();
  return {
    bang,
    query,
    url: bang.template.replaceAll('{q}', encodeURIComponent(query)),
  };
}

export interface AdapterExport {
  schema: 'lg-search-adapters-v1';
  exportedAt: number;
  engines: CustomEngineInput[];
  bangs: BangShortcut[];
}

export function exportSearchAdapters(engines: CustomEngineInput[]): string {
  const payload: AdapterExport = {
    schema: 'lg-search-adapters-v1',
    exportedAt: Date.now(),
    engines: engines.filter((engine) => !validateAdapterTemplate(engine.template)),
    bangs: BANG_SHORTCUTS,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseSearchAdapters(text: string): { engines: CustomEngineInput[]; error?: string } {
  try {
    const raw = JSON.parse(text) as unknown;
    if (!raw || typeof raw !== 'object') return { engines: [], error: 'invalid-json' };
    const data = raw as Record<string, unknown>;
    if (data.schema !== 'lg-search-adapters-v1') return { engines: [], error: 'unsupported-schema' };
    if (!Array.isArray(data.engines)) return { engines: [], error: 'missing-engines' };
    const engines: CustomEngineInput[] = [];
    const seen = new Set<string>();
    for (const item of data.engines.slice(0, 50)) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const id = typeof row.id === 'string' ? row.id.trim().slice(0, 64) : '';
      const name = typeof row.name === 'string' ? row.name.trim().slice(0, 40) : '';
      const template = typeof row.template === 'string' ? row.template.trim().slice(0, 400) : '';
      if (!id || !name || seen.has(id)) continue;
      if (validateAdapterTemplate(template)) continue;
      seen.add(id);
      engines.push({ id, name, template });
    }
    if (engines.length === 0 && data.engines.length > 0) return { engines: [], error: 'no-valid-engines' };
    return { engines };
  } catch {
    return { engines: [], error: 'invalid-json' };
  }
}

export function engineFromAdapter(input: CustomEngineInput): Engine {
  return {
    id: input.id,
    name: input.name,
    glyph: input.name.slice(0, 1).toUpperCase() || '?',
    icon: 'icons/engines/search.svg',
    kind: input.target ? 'ai' : 'web',
    target: input.target,
    custom: true,
    buildUrl: (query: string) => input.template.replaceAll('{q}', encodeURIComponent(query)),
  };
}