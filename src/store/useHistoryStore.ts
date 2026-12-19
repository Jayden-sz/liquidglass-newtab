import { create } from 'zustand';
import { decryptHistory, encryptHistory, clearEncryptedHistory } from '../lib/crypto';
import { prepareHistoryImage, type SearchImage } from '../lib/imageDrop';
import type { AiTarget } from '../lib/searchEngines';

const MAX_ITEMS = 20;

export interface HistoryEntry {
  id: string;
  text: string;
  at: number;
  /** 560px 的历史快照；点击历史时可以直接带回搜索栏 */
  image?: SearchImage;
  /** 当时使用的搜索引擎 / AI 目标，复现时保持一致 */
  engineId?: string;
  /** 图片当时发给了哪个 AI 模型；文字历史不记录目标 */
  target?: AiTarget;
  /** 归档后只保留在设置页，不进入搜索联想 */
  archived?: boolean;
}

interface HistoryState {
  items: HistoryEntry[];
  loading: boolean;
  load: () => Promise<void>;
  add: (query: string, image?: SearchImage | null, target?: AiTarget, engineId?: string) => Promise<void>;
  archive: (id: string) => Promise<void>;
  archiveAll: () => Promise<void>;
  remove: (id: string) => Promise<void>;
  clear: () => Promise<void>;
}

function normalize(raw: unknown): HistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: HistoryEntry[] = [];
  const seen = new Set<string>();
  raw.forEach((entry, index) => {
    if (out.length >= MAX_ITEMS) return;
    if (typeof entry === 'string') {
      const text = entry.trim();
      if (text) out.push({ id: `legacy-${index}`, text, at: 0 });
      return;
    }
    if (!entry || typeof entry !== 'object') return;
    const record = entry as Record<string, unknown>;
    const text = String(record.text ?? record.query ?? '').trim();
    if (!text) return;
    const image = record.image as SearchImage | undefined;
    const validImage =
      image && typeof image.dataUrl === 'string' && image.dataUrl.startsWith('data:image/') ? image : undefined;
    const target = record.target;
    const engineId = String(record.engineId ?? '').trim();
    let id = String(record.id ?? `legacy-${index}`);
    while (seen.has(id)) id = `${id}-${index}`;
    seen.add(id);
    out.push({
      id,
      text,
      at: Number(record.at ?? 0) || 0,
      ...(validImage ? { image: validImage } : {}),
      ...(target === 'deepseek' || target === 'doubao' || target === 'doubao-work' ? { target } : {}),
      ...(engineId ? { engineId } : {}),
      ...(record.archived === true ? { archived: true } : {}),
    });
  });
  return out;
}

/** 落盘失败（密钥异常、配额抖动）不该拖垮搜索本身：内存里的历史照常可用 */
async function persistHistory(items: HistoryEntry[]): Promise<void> {
  try {
    await encryptHistory(items);
  } catch (error) {
    console.warn('[lg] 搜索历史写入失败', error);
  }
}

/**
 * 搜索历史与主配置分开存储：
 * 配置走 zustand persist，历史走 AES-GCM 密文，避免每次改布局都重写历史密文。
 * 图片历史只存 560px 快照，点击后能直接复现图文搜索。
 */
export const useHistoryStore = create<HistoryState>()((set, get) => ({
  items: [],
  loading: true,

  load: async () => {
    const raw = await decryptHistory<unknown>([]);
    set({ items: normalize(raw), loading: false });
  },

  add: async (query, image, target, engineId) => {
    const value = query.trim() || (image ? '图片搜索' : '');
    if (!value) return;
    const snapshot = image ? await prepareHistoryImage(image).catch(() => image) : undefined;
    const next: HistoryEntry[] = [
      {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        text: value,
        at: Date.now(),
        ...(snapshot ? { image: snapshot } : {}),
        ...(engineId ? { engineId } : {}),
        ...(image && target ? { target } : {}),
      },
      ...get().items.filter(
        (item) =>
          !(
            item.text === value &&
            (item.image?.dataUrl ?? '') === (snapshot?.dataUrl ?? '')
          ),
      ),
    ].slice(0, MAX_ITEMS);
    set({ items: next });
    await persistHistory(next);
  },

  archive: async (id) => {
    const next = get().items.map((item) => (item.id === id ? { ...item, archived: true } : item));
    set({ items: next });
    await persistHistory(next);
  },

  archiveAll: async () => {
    const next = get().items.map((item) => ({ ...item, archived: true }));
    set({ items: next });
    await persistHistory(next);
  },

  remove: async (id) => {
    const next = get().items.filter((item) => item.id !== id);
    set({ items: next });
    await persistHistory(next);
  },

  clear: async () => {
    set({ items: [] });
    try {
      await clearEncryptedHistory();
    } catch (error) {
      console.warn('[lg] 清空搜索历史失败', error);
    }
  },
}));
