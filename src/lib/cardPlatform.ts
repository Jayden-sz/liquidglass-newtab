/**
 * W5 §4.4：卡片契约 v2 辅助、本地声明式卡片包校验与健康面板数据。
 * 本地包只接受受限字段与声明式渲染类型，不执行任意 JS、不包含 URL 请求/密钥读取字段。
 */

export interface CardContractV2 {
  minW: number;
  minH: number;
  variants: Record<'compact' | 'standard' | 'wide', { w: number; h: number }>;
  states: ['empty', 'loading', 'error'];
  actions: ['configure', 'hide', 'duplicate', 'move', 'reset'];
}

export interface CardMetaLike {
  id: string;
  minW: number;
  minH: number;
  defaultW: number;
  defaultH: number;
  maxWidth: number;
  maxH: number;
}

export function cardContractV2(meta: CardMetaLike): CardContractV2 {
  const standardW = Math.max(meta.minW, Math.min(meta.maxWidth, meta.defaultW));
  const standardH = Math.max(meta.minH, Math.min(meta.maxH, meta.defaultH));
  return {
    minW: meta.minW,
    minH: meta.minH,
    variants: {
      compact: { w: Math.max(meta.minW, Math.round(standardW * 0.72)), h: Math.max(meta.minH, Math.round(standardH * 0.72)) },
      standard: { w: standardW, h: standardH },
      wide: { w: Math.min(meta.maxWidth, Math.round(standardW * 1.45)), h: standardH },
    },
    states: ['empty', 'loading', 'error'],
    actions: ['configure', 'hide', 'duplicate', 'move', 'reset'],
  };
}

export type DeclarativeCardKind = 'text' | 'note' | 'todo' | 'countdown';

export interface LocalCardDefinition {
  id: string;
  title: string;
  kind: DeclarativeCardKind;
  body?: string;
  accent?: string;
  defaultW?: number;
  defaultH?: number;
}

export interface LocalCardPack {
  schema: 'lg-card-pack-v1';
  version: number;
  id: string;
  name: string;
  cards: LocalCardDefinition[];
}

const ALLOWED_KINDS: DeclarativeCardKind[] = ['text', 'note', 'todo', 'countdown'];
const ALLOWED_KEYS = new Set(['schema', 'version', 'id', 'name', 'cards', 'cardId', 'cardTitle', 'kind', 'body', 'accent', 'defaultW', 'defaultH']);

/** 本地卡片包 JSON 校验；未知字段直接拒绝，避免偷偷夹带脚本/网络字段。 */
export function parseLocalCardPack(text: string): { pack: LocalCardPack | null; error?: string } {
  try {
    const raw = JSON.parse(text) as unknown;
    if (!raw || typeof raw !== 'object') return { pack: null, error: 'invalid-json' };
    const obj = raw as Record<string, unknown>;
    if (obj.schema !== 'lg-card-pack-v1') return { pack: null, error: 'unsupported-schema' };
    if (typeof obj.id !== 'string' || !obj.id.trim()) return { pack: null, error: 'missing-id' };
    if (typeof obj.name !== 'string' || !obj.name.trim()) return { pack: null, error: 'missing-name' };
    if (!Array.isArray(obj.cards) || obj.cards.length === 0 || obj.cards.length > 24) return { pack: null, error: 'bad-cards' };
    const cards: LocalCardDefinition[] = [];
    const seen = new Set<string>();
    for (const item of obj.cards) {
      if (!item || typeof item !== 'object') return { pack: null, error: 'bad-card' };
      const row = item as Record<string, unknown>;
      for (const key of Object.keys(row)) {
        if (!ALLOWED_KEYS.has(key)) return { pack: null, error: `forbidden-key:${key}` };
      }
      if (typeof row.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,31}$/i.test(row.id) || seen.has(row.id)) return { pack: null, error: 'bad-card-id' };
      if (typeof row.title !== 'string' || !row.title.trim()) return { pack: null, error: 'bad-card-title' };
      if (!ALLOWED_KINDS.includes(row.kind as DeclarativeCardKind)) return { pack: null, error: 'unsupported-kind' };
      seen.add(row.id);
      cards.push({
        id: row.id,
        title: row.title.trim().slice(0, 48),
        kind: row.kind as DeclarativeCardKind,
        body: typeof row.body === 'string' ? row.body.slice(0, 2000) : '',
        accent: typeof row.accent === 'string' && /^#[0-9a-f]{6}$/i.test(row.accent) ? row.accent : undefined,
        defaultW: typeof row.defaultW === 'number' && Number.isFinite(row.defaultW) ? Math.min(600, Math.max(140, Math.round(row.defaultW))) : 200,
        defaultH: typeof row.defaultH === 'number' && Number.isFinite(row.defaultH) ? Math.min(500, Math.max(90, Math.round(row.defaultH))) : 130,
      });
    }
    return {
      pack: {
        schema: 'lg-card-pack-v1',
        version: typeof obj.version === 'number' && Number.isFinite(obj.version) ? Math.max(1, Math.round(obj.version)) : 1,
        id: obj.id.trim().slice(0, 48),
        name: obj.name.trim().slice(0, 48),
        cards,
      },
    };
  } catch {
    return { pack: null, error: 'invalid-json' };
  }
}

/** 声明式 renderer：只返回受限文本视图，绝不 eval / 不发请求 / 不读取密钥。 */
export function renderDeclarativeCard(card: LocalCardDefinition): { title: string; lines: string[]; accent?: string } {
  const body = (card.body || '').trim();
  const lines = card.kind === 'todo' ? body.split('\n').filter(Boolean).map((line) => `☐ ${line.replace(/^[-*]\s*/, '')}`) : body.split('\n');
  return { title: card.title, lines: lines.slice(0, 12), accent: card.accent };
}

export interface RectLike {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function overlapPairs(rects: RectLike[]): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      const a = rects[i];
      const b = rects[j];
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox > 4 && oy > 4) pairs.push([a.id, b.id]);
    }
  }
  return pairs;
}

export interface WidgetHealth {
  total: number;
  enabled: number;
  overlaps: number;
  errors: number;
  slow: number;
  quotaPercent: number;
}

export function summarizeWidgetHealth(input: { total: number; enabled: number; rects: RectLike[]; errors: number; slow: number; quotaPercent: number }): WidgetHealth {
  return {
    total: input.total,
    enabled: input.enabled,
    overlaps: overlapPairs(input.rects).length,
    errors: input.errors,
    slow: input.slow,
    quotaPercent: input.quotaPercent,
  };
}