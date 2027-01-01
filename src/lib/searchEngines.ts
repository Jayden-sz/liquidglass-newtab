/** 搜索中心：内置网页引擎 + 以图搜图 + AI 网页端 + 用户自定义引擎 */

export type AiTarget =
  | 'deepseek'
  | 'doubao'
  | 'doubao-work'
  | 'wenxin'
  | 'yuanbao'
  | 'kimi'
  | 'qianwen';
export type ImageSearchProvider = 'google-lens' | 'baidu-image';
export type EngineKind = 'web' | 'ai' | 'image';

/** 多站同搜一次最多打开几个站点，避免一口气把标签栏塞满 */
export const MULTI_SEARCH_LIMIT = 4;
/** 自定义搜索引擎上限，导入与新增共用同一阈值 */
export const CUSTOM_ENGINE_LIMIT = 12;

const ENGINE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export interface Engine {
  id: string;
  name: string;
  /** 图标缺失时的文字字形，避免引外链 favicon（隐私优先 + 离线可用） */
  glyph: string;
  /** 随包 SVG；官方图优先，没有官方图的模型/自定义引擎用统一手绘图标 */
  icon: string;
  kind: EngineKind;
  target?: AiTarget;
  imageProvider?: ImageSearchProvider;
  buildUrl: (query: string) => string;
  custom?: boolean;
}

export interface CustomEngineInput {
  id: string;
  name: string;
  template: string;
  /** 不填即普通网页搜索；填 AI 目标时走新会话自动填词 */
  target?: AiTarget;
}

export const AI_BASE_URLS: Record<AiTarget, string> = {
  deepseek: 'https://chat.deepseek.com/',
  doubao: 'https://www.doubao.com/chat/',
  'doubao-work': 'https://www.doubao.com/chat/',
  wenxin: 'https://yiyan.baidu.com/',
  yuanbao: 'https://yuanbao.tencent.com/',
  kimi: 'https://www.kimi.com/',
  qianwen: 'https://www.qianwen.com/',
};

export const AI_TARGET_LABELS: Record<AiTarget, string> = {
  deepseek: 'DeepSeek 新会话',
  doubao: '豆包对话',
  'doubao-work': '豆包工作模式',
  wenxin: '文心一言新会话',
  yuanbao: '腾讯元宝新会话',
  kimi: 'Kimi 新会话',
  qianwen: '千问新会话',
};

/** 短名：toast、按钮与引擎列表统一从这里取，避免各处再写三元表达式 */
export const AI_TARGET_NAMES: Record<AiTarget, string> = {
  deepseek: 'DeepSeek',
  doubao: '豆包',
  'doubao-work': '豆包工作',
  wenxin: '文心一言',
  yuanbao: '腾讯元宝',
  kimi: 'Kimi',
  qianwen: '千问',
};

export function isAiTarget(value: unknown): value is AiTarget {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(AI_TARGET_LABELS, value);
}

export function aiTargetName(target: AiTarget | null | undefined): string {
  return target && isAiTarget(target) ? AI_TARGET_NAMES[target] : 'AI';
}

/** 豆包与豆包工作共用工作模式图标，不使用豆包大头像 */
export const AI_TARGET_ICONS: Record<AiTarget, string> = {
  deepseek: 'icons/engines/deepseek.svg',
  doubao: 'icons/engines/doubao-work.svg',
  'doubao-work': 'icons/engines/doubao-work.svg',
  wenxin: 'icons/engines/wenxin.svg',
  yuanbao: 'icons/engines/yuanbao.svg',
  kimi: 'icons/engines/kimi.svg',
  qianwen: 'icons/engines/qianwen.svg',
};

export const GENERIC_ENGINE_ICON = 'icons/engines/search.svg';

const q = (value: string) => encodeURIComponent(value);

const aiEngine = (id: string, name: string, glyph: string, target: AiTarget): Engine => ({
  id,
  name,
  glyph,
  icon: AI_TARGET_ICONS[target],
  kind: 'ai',
  target,
  buildUrl: () => AI_BASE_URLS[target],
});

const imageEngine = (
  id: string,
  name: string,
  glyph: string,
  icon: string,
  imageProvider: ImageSearchProvider,
): Engine => ({
  id,
  name,
  glyph,
  icon,
  kind: 'image',
  imageProvider,
  buildUrl: () => '',
});

export const BUILTIN_ENGINES: Engine[] = [
  {
    id: 'bing',
    name: 'Bing',
    glyph: 'B',
    icon: 'icons/engines/bing.svg',
    kind: 'web',
    buildUrl: (query) => `https://www.bing.com/search?q=${q(query)}`,
  },
  {
    id: 'google',
    name: 'Google',
    glyph: 'G',
    icon: 'icons/engines/google.svg',
    kind: 'web',
    buildUrl: (query) => `https://www.google.com/search?q=${q(query)}`,
  },
  {
    id: 'baidu',
    name: '百度',
    glyph: '百',
    icon: 'icons/engines/baidu.svg',
    kind: 'web',
    buildUrl: (query) => `https://www.baidu.com/s?wd=${q(query)}`,
  },
  {
    id: 'ddg',
    name: 'DuckDuckGo',
    glyph: 'D',
    icon: 'icons/engines/duckduckgo.svg',
    kind: 'web',
    buildUrl: (query) => `https://duckduckgo.com/?q=${q(query)}`,
  },
  {
    id: 'bilibili',
    name: '哔哩哔哩',
    glyph: 'B',
    icon: 'icons/engines/bilibili.svg',
    kind: 'web',
    buildUrl: (query) => `https://search.bilibili.com/video?keyword=${q(query)}`,
  },
  imageEngine('google-lens', 'Google Lens', 'L', 'icons/engines/google-lens.svg', 'google-lens'),
  imageEngine('baidu-image', '百度识图', '识', 'icons/engines/baidu.svg', 'baidu-image'),
  aiEngine('deepseek', 'DeepSeek', 'DS', 'deepseek'),
  aiEngine('doubao', '豆包', '豆', 'doubao'),
  aiEngine('doubao-work', '豆包工作', '工', 'doubao-work'),
  aiEngine('wenxin', '文心一言', '文', 'wenxin'),
  aiEngine('yuanbao', '腾讯元宝', '元', 'yuanbao'),
  aiEngine('kimi', 'Kimi', 'K', 'kimi'),
  aiEngine('qianwen', '千问', '千', 'qianwen'),
];

export function engineToUrl(engine: Engine, query: string): string {
  return engine.buildUrl(query.trim());
}

/**
 * 空输入按回车时的落点：AI 走新会话，网页引擎回首页。
 * 不用 buildUrl('')，否则会拼出一个 q= 空关键词的搜索页。
 */
export function engineHomeUrl(engine: Engine): string {
  if (engine.kind === 'ai' && engine.target) return AI_BASE_URLS[engine.target];
  const homes: Record<string, string> = {
    bing: 'https://www.bing.com/',
    google: 'https://www.google.com/',
    baidu: 'https://www.baidu.com/',
    ddg: 'https://duckduckgo.com/',
    bilibili: 'https://www.bilibili.com/',
  };
  if (homes[engine.id]) return homes[engine.id];
  if (engine.kind === 'image') return 'https://www.baidu.com/';
  try {
    const probe = engine.buildUrl('test');
    const url = new URL(probe);
    return `${url.origin}/`;
  } catch {
    return 'https://www.bing.com/';
  }
}

export function customEngineFrom(input: CustomEngineInput): Engine {
  const name = String(input.name ?? '').trim().slice(0, 24) || '自定义';
  if (isAiTarget(input.target)) {
    const target = input.target;
    return {
      ...aiEngine(input.id, name, AI_TARGET_LABELS[target].slice(0, 2), target),
      custom: true,
    };
  }
  const template = String(input.template ?? '').trim();
  if (validateTemplate(template) === null) {
    return {
      id: input.id,
      name,
      glyph: name.slice(0, 1),
      icon: GENERIC_ENGINE_ICON,
      kind: 'web',
      custom: true,
      buildUrl: (query) => template.replace('%s', q(query)),
    };
  }
  // 脏数据不能让搜索区在渲染时抛异常；退回内置网页搜索但仍保留其条目位置
  const fallback = BUILTIN_ENGINES[0];
  return { ...fallback, id: input.id, name, glyph: name.slice(0, 1), custom: true };
}

export function sanitizeCustomEngine(value: unknown): CustomEngineInput | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== 'string' || !ENGINE_ID_PATTERN.test(item.id)) return null;
  if (BUILTIN_ENGINES.some((engine) => engine.id === item.id)) return null;
  if (typeof item.name !== 'string' || typeof item.template !== 'string') return null;
  const name = item.name.trim().slice(0, 24) || '自定义';
  const template = item.template.trim().slice(0, 500);
  let target: AiTarget | undefined;
  if (item.target !== undefined && item.target !== null && item.target !== '') {
    if (!isAiTarget(item.target)) return null;
    target = item.target;
  }
  if (!target && validateTemplate(template) !== null) return null;
  if (target && template && validateTemplate(template) !== null) return null;
  return target ? { id: item.id, name, template, target } : { id: item.id, name, template };
}

export function sanitizeCustomEngines(value: unknown): CustomEngineInput[] {
  if (!Array.isArray(value)) return [];
  const out: CustomEngineInput[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    const clean = sanitizeCustomEngine(entry);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    out.push(clean);
    if (out.length >= CUSTOM_ENGINE_LIMIT) break;
  }
  return out;
}

export function hasKnownEngine(id: string, custom: CustomEngineInput[]): boolean {
  return BUILTIN_ENGINES.some((item) => item.id === id) || custom.some((item) => item.id === id);
}

export function findEngine(id: string, custom: CustomEngineInput[]): Engine | null {
  const builtin = BUILTIN_ENGINES.find((item) => item.id === id);
  if (builtin) return builtin;
  const found = custom.find((item) => item.id === id);
  return found ? customEngineFrom(found) : null;
}

export function getEngine(id: string, custom: CustomEngineInput[]): Engine {
  return findEngine(id, custom) ?? BUILTIN_ENGINES[0];
}

/** 自定义引擎模板校验：普通网址搜索必须能拼出 http(s) 地址 */
export function validateTemplate(template: string): string | null {
  const value = template.trim();
  if (!value) return '请填写搜索地址';
  if (!/^https?:\/\//i.test(value)) return '需要以 http:// 或 https:// 开头';
  if (!value.includes('%s')) return '请用 %s 表示关键词位置';
  try {
    const probe = new URL(value.replace('%s', 'test'));
    if (!probe.hostname) return '地址不完整';
  } catch {
    return '地址格式不正确';
  }
  return null;
}
