/**
 * W5 §4.1：本地搜索索引（IndexedDB 增量缓存 + 内存检索）。
 * 只读取已授权的数据源：书签 / 常去网站 / 打开标签需要对应可选权限；卡片标题与设置项来自本地注册表。
 * 全流程 0 网络请求，索引失败时调用方回退到内存结果，不影响首屏。
 */

export type LocalDocType = 'bookmark' | 'topSite' | 'tab' | 'card' | 'setting';

export interface LocalDoc {
  id: string;
  type: LocalDocType;
  title: string;
  subtitle?: string;
  url?: string;
  text?: string;
  updatedAt: number;
}

export interface LocalIndexCounts {
  bookmark: number;
  topSite: number;
  tab: number;
  card: number;
  setting: number;
}

export interface BuildLocalIndexOptions {
  cards: Array<{ id: string; title: string; subtitle?: string }>;
  settings: Array<{ id: string; title: string; subtitle?: string }>;
}

const DB_NAME = 'liquidglass-local-index';
const DB_VERSION = 1;
const STORE = 'docs';

function hasIDB(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase | null> {
  if (!hasIDB()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('type', 'type', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function replaceType(type: LocalDocType, docs: LocalDoc[]): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const byType = store.index('type');
      const cursorRequest = byType.openCursor(IDBKeyRange.only(type));
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        } else {
          docs.forEach((doc) => store.put(doc));
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadLocalIndex(): Promise<LocalDoc[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).getAll();
      request.onsuccess = () => {
        db.close();
        resolve(Array.isArray(request.result) ? (request.result as LocalDoc[]) : []);
      };
      request.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });
}

export async function clearLocalIndex(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function hasPermission(name: string): Promise<boolean> {
  try {
    const api = (globalThis as unknown as { chrome?: typeof chrome }).chrome;
    if (!api?.permissions?.contains) return false;
    return await api.permissions.contains({ permissions: [name] });
  } catch {
    return false;
  }
}

async function readChromeBookmarks(): Promise<LocalDoc[]> {
  const api = (globalThis as unknown as { chrome?: typeof chrome }).chrome;
  if (!api?.bookmarks?.getTree || !(await hasPermission('bookmarks'))) return [];
  const tree = await api.bookmarks.getTree();
  const docs: LocalDoc[] = [];
  const walk = (nodes: chrome.bookmarks.BookmarkTreeNode[]) => {
    nodes.forEach((node) => {
      if (node.url) {
        docs.push({
          id: `bookmark:${node.id}`,
          type: 'bookmark',
          title: node.title || node.url,
          subtitle: node.url,
          url: node.url,
          text: `${node.title || ''} ${node.url}`,
          updatedAt: node.dateAdded || Date.now(),
        });
      }
      if (node.children) walk(node.children);
    });
  };
  walk(tree);
  return docs.slice(0, 5000);
}

async function readChromeTopSites(): Promise<LocalDoc[]> {
  const api = (globalThis as unknown as { chrome?: typeof chrome }).chrome;
  if (!api?.topSites?.get || !(await hasPermission('topSites'))) return [];
  const sites = await api.topSites.get();
  return sites
    .filter((site) => Boolean(site.url))
    .slice(0, 500)
    .map((site, index) => ({
      id: `topSite:${site.url || index}`,
      type: 'topSite' as const,
      title: site.title || site.url || '',
      subtitle: site.url || '',
      url: site.url,
      text: `${site.title || ''} ${site.url || ''}`,
      updatedAt: Date.now(),
    }));
}

async function readChromeTabs(): Promise<LocalDoc[]> {
  const api = (globalThis as unknown as { chrome?: typeof chrome }).chrome;
  if (!api?.tabs?.query || !(await hasPermission('tabs'))) return [];
  const tabs = await api.tabs.query({});
  return tabs
    .filter((tab) => Boolean(tab.url && !tab.url.startsWith('chrome://') && !tab.url.startsWith('edge://')))
    .slice(0, 1000)
    .map((tab) => ({
      id: `tab:${tab.id ?? tab.url}`,
      type: 'tab' as const,
      title: tab.title || tab.url || '',
      subtitle: tab.url || '',
      url: tab.url,
      text: `${tab.title || ''} ${tab.url || ''}`,
      updatedAt: Date.now(),
    }));
}

export function scheduleIdle(task: () => void, timeout = 1500): () => void {
  const idle = (globalThis as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
  const cancel = (globalThis as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
  if (typeof idle === 'function') {
    const id = idle(task, { timeout });
    return () => cancel?.(id);
  }
  const id = globalThis.setTimeout(task, 60);
  return () => globalThis.clearTimeout(id);
}

/** 增量重建索引：卡片/设置项立即写；可选权限数据仅在已授权时读取并写入。 */
export async function buildLocalIndex(options: BuildLocalIndexOptions): Promise<{ docs: LocalDoc[]; counts: LocalIndexCounts; persisted: boolean }> {
  const now = Date.now();
  const cardDocs: LocalDoc[] = options.cards.map((card) => ({
    id: `card:${card.id}`,
    type: 'card',
    title: card.title,
    subtitle: card.subtitle,
    text: `${card.title} ${card.subtitle || ''} ${card.id}`,
    updatedAt: now,
  }));
  const settingDocs: LocalDoc[] = options.settings.map((item) => ({
    id: `setting:${item.id}`,
    type: 'setting',
    title: item.title,
    subtitle: item.subtitle,
    text: `${item.title} ${item.subtitle || ''} ${item.id}`,
    updatedAt: now,
  }));

  let bookmarks: LocalDoc[] = [];
  let topSites: LocalDoc[] = [];
  let tabs: LocalDoc[] = [];
  try {
    [bookmarks, topSites, tabs] = await Promise.all([readChromeBookmarks(), readChromeTopSites(), readChromeTabs()]);
  } catch {
    // 权限被拒绝或浏览器接口不可用时，只保留本地注册表索引
  }

  const docs = [...cardDocs, ...settingDocs, ...bookmarks, ...topSites, ...tabs];
  let persisted = true;
  try {
    const results = await Promise.all([
      replaceType('card', cardDocs),
      replaceType('setting', settingDocs),
      replaceType('bookmark', bookmarks),
      replaceType('topSite', topSites),
      replaceType('tab', tabs),
    ]);
    persisted = results.every(Boolean);
  } catch {
    persisted = false;
  }

  return {
    docs,
    persisted,
    counts: {
      card: cardDocs.length,
      setting: settingDocs.length,
      bookmark: bookmarks.length,
      topSite: topSites.length,
      tab: tabs.length,
    },
  };
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

export interface LocalSearchHit {
  doc: LocalDoc;
  score: number;
}

/** 内存检索：标题前缀/包含优先，其次 URL 与正文；20k 文档线性扫描保持在 30ms 内。 */
export function searchLocalDocs(query: string, docs: LocalDoc[], limit = 8): LocalSearchHit[] {
  const needle = normalize(query);
  if (!needle) return [];
  const terms = needle.split(' ').filter(Boolean);
  const hits: LocalSearchHit[] = [];
  for (const doc of docs) {
    const title = normalize(doc.title || '');
    const body = normalize(`${doc.subtitle || ''} ${doc.url || ''} ${doc.text || ''}`);
    let score = 0;
    let allMatch = true;
    for (const term of terms) {
      let termScore = 0;
      if (title === term) termScore += 120;
      else if (title.startsWith(term)) termScore += 80;
      else if (title.includes(term)) termScore += 48;
      if (body.includes(term)) termScore += 16;
      if (termScore === 0) {
        allMatch = false;
        break;
      }
      score += termScore;
    }
    if (!allMatch) continue;
    if (doc.type === 'card' || doc.type === 'setting') score += 6;
    if (doc.type === 'tab' || doc.type === 'topSite') score += 3;
    hits.push({ doc, score });
  }
  hits.sort((a, b) => b.score - a.score || b.doc.updatedAt - a.doc.updatedAt);
  return hits.slice(0, limit);
}

export function benchmarkLocalSearch(docs: LocalDoc[], rounds = 20): { docs: number; p95Ms: number; avgMs: number } {
  const times: number[] = [];
  for (let i = 0; i < rounds; i += 1) {
    const start = performance.now();
    searchLocalDocs(i % 2 === 0 ? 'setting' : '设计', docs, 8);
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  const p95 = times[Math.min(times.length - 1, Math.floor(times.length * 0.95))] ?? 0;
  const avg = times.reduce((sum, value) => sum + value, 0) / Math.max(1, times.length);
  return { docs: docs.length, p95Ms: p95, avgMs: avg };
}