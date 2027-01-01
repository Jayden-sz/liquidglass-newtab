/**
 * W5 §4.3：版本化导出包（JSON + 资产 manifest）、SHA-256 checksum、导入校验与自动快照（保留 5 份）、
 * 存储配额与孤儿视频资产 GC。所有操作纯本地，不新增权限。
 */
import type { AppSettings } from '../store/useAppStore';
import { storageGet, storageSet } from './storage';

export const DATA_PACKAGE_SCHEMA = 'lg-package-v1';
export const DATA_PACKAGE_VERSION = 2;
const SNAPSHOT_KEY = 'lg.snapshots.v1';
export const SNAPSHOT_LIMIT = 5;

export interface AssetManifestEntry {
  id: string;
  kind: 'image' | 'video' | 'video-poster';
  name: string;
  bytes?: number;
  included: boolean;
}

export interface DataPackageManifest {
  schema: typeof DATA_PACKAGE_SCHEMA;
  formatVersion: number;
  exportedAt: number;
  appVersion: string;
  checksum: string;
  checksumAlgorithm: 'SHA-256';
  includesAssets: boolean;
  assets: AssetManifestEntry[];
  counts: {
    widgets: number;
    notes: number;
    todos: number;
    historyExcluded: true;
    keysExcluded: true;
  };
}

export interface DataPackage {
  manifest: DataPackageManifest;
  settings: Record<string, unknown>;
  /** 可选资产：仅包含图片缩略图的 data URL；视频 Blob 只记录 manifest，不内嵌 */
  assets?: Record<string, string>;
}

export interface DataSnapshot {
  id: string;
  at: number;
  reason: string;
  checksum: string;
  schema: string;
  settings: Record<string, unknown>;
}

const SECRET_KEY_PATTERN = /^(?:apiKey|key|token|secret|password|authorization|deepseekApiKey)$/i;
const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

/** 深拷贝并剔除密钥字段；任何导出/快照都经过这里。 */
export function sanitizeSettings<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => sanitizeSettings(item)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([key, item]) => {
      if (UNSAFE_KEYS.has(key) || SECRET_KEY_PATTERN.test(key)) return;
      out[key] = sanitizeSettings(item);
    });
    return out as T;
  }
  return value;
}

const compareCodeUnits = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function stableStringifyWith(value: unknown, compare: (a: string, b: string) => number): string {
  if (Array.isArray(value)) return `[${value.map((item) => stableStringifyWith(item, compare)).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => compare(a, b));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableStringifyWith(item, compare)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** 键按 UTF-16 code unit 排序，保证同一份数据在不同语言环境得到相同校验和 */
function stableStringify(value: unknown): string {
  return stableStringifyWith(value, compareCodeUnits);
}

/** 兼容旧版本用 localeCompare 生成的校验和，仅用于导入时复核 */
function legacyStableStringify(value: unknown): string {
  return stableStringifyWith(value, (a, b) => a.localeCompare(b));
}

export async function sha256Hex(text: string): Promise<string> {
  try {
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  } catch {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return `fnv-${(hash >>> 0).toString(16).padStart(8, '0')}`;
  }
}

function collectAssetManifest(settings: AppSettings, includesAssets: boolean): AssetManifestEntry[] {
  const manifest: AssetManifestEntry[] = [];
  const seen = new Set<string>();
  const bg = settings.bg;
  (bg.images || []).forEach((asset) => {
    const id = `image:${asset.id}`;
    if (seen.has(id)) return;
    seen.add(id);
    manifest.push({ id, kind: 'image', name: asset.name, bytes: asset.thumb?.length ?? 0, included: includesAssets });
  });
  (bg.videos || []).forEach((asset) => {
    const id = `video:${asset.id}`;
    if (seen.has(id)) return;
    seen.add(id);
    manifest.push({ id, kind: 'video', name: asset.name, included: false });
  });
  Object.values(settings.spaces || {}).forEach((space) => {
    if (space?.bg.imageId && !seen.has(`image:${space.bg.imageId}`)) {
      seen.add(`image:${space.bg.imageId}`);
      manifest.push({ id: `image:${space.bg.imageId}`, kind: 'image', name: space.bg.imageId, included: false });
    }
    if (space?.bg.videoId && !seen.has(`video:${space.bg.videoId}`)) {
      seen.add(`video:${space.bg.videoId}`);
      manifest.push({ id: `video:${space.bg.videoId}`, kind: 'video', name: space.bg.videoName || space.bg.videoId, included: false });
    }
  });
  return manifest;
}

export async function createDataPackage(state: AppSettings, options: { includeAssets: boolean; appVersion: string }): Promise<DataPackage> {
  const settings = sanitizeSettings(state) as unknown as Record<string, unknown>;
  const assets: Record<string, string> = {};
  if (options.includeAssets) {
    const seen = new Set<string>();
    (state.bg.images || []).forEach((asset) => {
      if (seen.has(asset.id)) return;
      seen.add(asset.id);
      assets[`image:${asset.id}`] = asset.thumb;
    });
  }
  const assetManifest = collectAssetManifest(state, options.includeAssets);
  const hashInput = stableStringify({ settings, assets });
  const checksum = await sha256Hex(hashInput);
  const manifest: DataPackageManifest = {
    schema: DATA_PACKAGE_SCHEMA,
    formatVersion: DATA_PACKAGE_VERSION,
    exportedAt: Date.now(),
    appVersion: options.appVersion,
    checksum,
    checksumAlgorithm: 'SHA-256',
    includesAssets: options.includeAssets,
    assets: assetManifest,
    counts: {
      widgets: Object.keys(state.widgets || {}).length,
      notes: state.notes?.length ?? 0,
      todos: state.todo?.length ?? 0,
      historyExcluded: true,
      keysExcluded: true,
    },
  };
  return { manifest, settings, ...(options.includeAssets ? { assets } : {}) };
}

export async function serializeDataPackage(pkg: DataPackage): Promise<string> {
  return JSON.stringify(pkg, null, 2);
}

export interface ParsedDataPackage {
  pkg: DataPackage | null;
  error?: string;
}

export async function parseDataPackage(text: string): Promise<ParsedDataPackage> {
  try {
    const raw = JSON.parse(text) as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { pkg: null, error: 'invalid-json' };
    const obj = raw as Record<string, unknown>;
    const manifest = obj.manifest && typeof obj.manifest === 'object' && !Array.isArray(obj.manifest)
      ? (obj.manifest as Record<string, unknown>)
      : undefined;
    const settings = obj.settings;
    if (!manifest || manifest.schema !== DATA_PACKAGE_SCHEMA) return { pkg: null, error: 'unsupported-schema' };
    if (typeof manifest.formatVersion !== 'number' || !Number.isInteger(manifest.formatVersion) || manifest.formatVersion < 1 || manifest.formatVersion > DATA_PACKAGE_VERSION) {
      return { pkg: null, error: 'unsupported-version' };
    }
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return { pkg: null, error: 'missing-settings' };
    if (typeof manifest.checksum !== 'string') return { pkg: null, error: 'missing-checksum' };
    let assets: Record<string, string> = {};
    if (obj.assets !== undefined) {
      if (!obj.assets || typeof obj.assets !== 'object' || Array.isArray(obj.assets)) {
        return { pkg: null, error: 'invalid-assets' };
      }
      const assetEntries = Object.entries(obj.assets as Record<string, unknown>);
      if (assetEntries.some(([key, value]) => UNSAFE_KEYS.has(key) || typeof value !== 'string')) {
        return { pkg: null, error: 'invalid-assets' };
      }
      assets = Object.fromEntries(assetEntries) as Record<string, string>;
    }
    const payload = { settings: settings as Record<string, unknown>, assets };
    const expected = await sha256Hex(stableStringify(payload));
    if (expected !== manifest.checksum) {
      const legacy = await sha256Hex(legacyStableStringify(payload));
      if (legacy !== manifest.checksum) return { pkg: null, error: 'checksum-mismatch' };
    }
    return { pkg: { manifest: manifest as unknown as DataPackageManifest, settings: settings as Record<string, unknown>, assets: obj.assets ? assets : undefined } };
  } catch {
    return { pkg: null, error: 'invalid-json' };
  }
}

export async function listSnapshots(): Promise<DataSnapshot[]> {
  try {
    const data = await storageGet([SNAPSHOT_KEY]);
    const list = data[SNAPSHOT_KEY];
    return Array.isArray(list) ? (list as DataSnapshot[]).filter((item) => item && typeof item.id === 'string') : [];
  } catch {
    return [];
  }
}

/** 导入/迁移前自动快照，仅保留最近 5 份；体积过大或配额失败时静默跳过而不阻塞用户操作。 */
export async function createSnapshot(state: AppSettings, reason: string): Promise<DataSnapshot | null> {
  try {
    const settings = sanitizeSettings(state) as unknown as Record<string, unknown>;
    const checksum = await sha256Hex(stableStringify(settings));
    const snapshot: DataSnapshot = {
      id: `snap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      at: Date.now(),
      reason,
      checksum,
      schema: DATA_PACKAGE_SCHEMA,
      settings,
    };
    const existing = await listSnapshots();
    const next = [snapshot, ...existing].slice(0, SNAPSHOT_LIMIT);
    await storageSet({ [SNAPSHOT_KEY]: next });
    return snapshot;
  } catch {
    return null;
  }
}

export async function restoreSnapshot(id: string): Promise<DataSnapshot | null> {
  const list = await listSnapshots();
  return list.find((item) => item.id === id) ?? null;
}

export interface StorageQuota {
  localBytes: number;
  localStorageUsage: number;
  quota: number;
  usage: number;
  percent: number;
  supported: boolean;
}

export async function readStorageQuota(): Promise<StorageQuota> {
  let localBytes = 0;
  try {
    const api = (globalThis as unknown as { chrome?: typeof chrome }).chrome;
    if (api?.storage?.local?.getBytesInUse) localBytes = await api.storage.local.getBytesInUse(null);
  } catch {
    localBytes = 0;
  }
  let usage = 0;
  let quota = 0;
  let supported = false;
  try {
    if (navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      usage = estimate.usage ?? 0;
      quota = estimate.quota ?? 0;
      supported = quota > 0;
    }
  } catch {
    supported = false;
  }
  const percent = quota > 0 ? Math.min(100, Math.round((usage / quota) * 1000) / 10) : 0;
  return { localBytes, localStorageUsage: usage, quota, usage, percent, supported };
}

async function openMediaDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return null;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null): void => {
      if (settled) {
        // 已经因错误/阻塞返回过，晚到的连接要立即关掉，避免泄漏
        db?.close();
        return;
      }
      settled = true;
      resolve(db);
    };
    try {
      const request = indexedDB.open('liquidglass-media', 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('backgrounds')) request.result.createObjectStore('backgrounds');
      };
      request.onsuccess = () => finish(request.result);
      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

function referencedVideoIds(state: AppSettings): Set<string> {
  const ids = new Set<string>();
  if (state.bg.videoId) ids.add(state.bg.videoId);
  (state.bg.videos || []).forEach((asset) => ids.add(asset.id));
  Object.values(state.spaces || {}).forEach((space) => {
    if (space?.bg.videoId) ids.add(space.bg.videoId);
  });
  return ids;
}

export async function findOrphanVideoIds(state: AppSettings): Promise<string[]> {
  const db = await openMediaDb();
  if (!db) return [];
  try {
    const keys = await new Promise<IDBValidKey[]>((resolve) => {
      const request = db.transaction('backgrounds', 'readonly').objectStore('backgrounds').getAllKeys();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => resolve([]);
    });
    const referenced = referencedVideoIds(state);
    const orphans: string[] = [];
    keys.forEach((key) => {
      const raw = String(key);
      const id = raw === 'bg-video' ? 'v1' : raw.startsWith('bg-video:') ? raw.slice('bg-video:'.length) : raw;
      if (!referenced.has(id)) orphans.push(raw);
    });
    return orphans;
  } catch {
    return [];
  } finally {
    db.close();
  }
}

export async function gcOrphanVideoAssets(state: AppSettings): Promise<number> {
  const orphans = await findOrphanVideoIds(state);
  if (orphans.length === 0) return 0;
  const db = await openMediaDb();
  if (!db) return 0;
  try {
    let committed = false;
    await new Promise<void>((resolve) => {
      const tx = db.transaction('backgrounds', 'readwrite');
      const store = tx.objectStore('backgrounds');
      tx.oncomplete = () => {
        committed = true;
        resolve();
      };
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
      try {
        orphans.forEach((key) => store.delete(key));
      } catch {
        try {
          tx.abort();
        } catch {
          // 事务已结束时无需再中止
        }
        resolve();
      }
    });
    return committed ? orphans.length : 0;
  } catch {
    return 0;
  } finally {
    db.close();
  }
}