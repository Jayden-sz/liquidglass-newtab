/**
 * 本地文件 / 文件夹入口。
 *
 * 浏览器扩展不能直接读磁盘路径，只能用 File System Access API 拿到「句柄」，
 * 句柄本身可以结构化克隆进 IndexedDB，下次新标签页还能继续用。
 * 不支持该 API 时退化成 <input type=file>，把 File 本身存进 IndexedDB（大文件会很占空间，
 * 所以限制单文件 24MB）。
 */

export type LocalKind = 'file' | 'dir';

export interface LocalMeta {
  key: string;
  name: string;
  kind: LocalKind;
}

interface StoredHandle {
  type: 'handle';
  handle: FileSystemFileHandle | FileSystemDirectoryHandle;
}

interface StoredFile {
  type: 'file';
  file: File;
}

interface StoredDir {
  type: 'dir';
  files: Array<{ name: string; path: string; file: File }>;
}

type StoredEntry = StoredHandle | StoredFile | StoredDir;

const DB_NAME = 'liquidglass-local';
const STORE = 'entries';
const MAX_FALLBACK_BYTES = 24 * 1024 * 1024;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const pending = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, 1);
    } catch (error) {
      reject(error instanceof Error ? error : new Error('本地文件库打不开'));
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('本地文件库打不开'));
    request.onblocked = () => reject(new Error('本地文件库被其它页面占用'));
  });
  dbPromise = pending;
  // 打不开时清掉缓存，下一次操作还能重试
  pending.catch(() => {
    if (dbPromise === pending) dbPromise = null;
  });
  return pending;
}

async function idbPut(key: string, value: StoredEntry): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('写入本地文件库失败'));
  });
}

async function idbGet(key: string): Promise<StoredEntry | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).get(key);
    request.onsuccess = () => resolve((request.result as StoredEntry | undefined) ?? null);
    request.onerror = () => reject(request.error ?? new Error('读取本地文件库失败'));
  });
}

async function idbDelete(key: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('删除本地文件失败'));
  });
}

export function hasFileSystemAccess(): boolean {
  return typeof window !== 'undefined' && typeof window.showOpenFilePicker === 'function';
}

const newKey = (): string => `lf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** 从 <input type=file> 兜底选一个文件 */
function pickViaInput(directory: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (directory) {
      input.multiple = true;
      // Chromium 专有属性，tsc 的 DOM 类型里没有
      (input as HTMLInputElement & { webkitdirectory: boolean }).webkitdirectory = true;
    }
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    document.body.appendChild(input);
    let settled = false;
    const done = (files: File[]) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => done(Array.from(input.files ?? [])));
    input.addEventListener('cancel', () => done([]));
    window.addEventListener('focus', () => window.setTimeout(() => done(Array.from(input.files ?? [])), 500), { once: true });
    input.click();
  });
}

export async function pickLocalFile(): Promise<LocalMeta | null> {
  try {
    if (hasFileSystemAccess() && window.showOpenFilePicker) {
      const handles = await window.showOpenFilePicker({ multiple: false });
      const handle = handles[0];
      if (!handle) return null;
      const key = newKey();
      await idbPut(key, { type: 'handle', handle });
      return { key, name: handle.name, kind: 'file' };
    }
    const files = await pickViaInput(false);
    const file = files[0];
    if (!file) return null;
    if (file.size > MAX_FALLBACK_BYTES) {
      throw new Error('浏览器不支持持久文件句柄，超过 24MB 的文件无法保存');
    }
    const key = newKey();
    await idbPut(key, { type: 'file', file });
    return { key, name: file.name, kind: 'file' };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    throw error;
  }
}

export async function pickLocalFolder(): Promise<LocalMeta | null> {
  try {
    if (hasFileSystemAccess() && window.showDirectoryPicker) {
      const handle = await window.showDirectoryPicker({ mode: 'read' });
      const key = newKey();
      await idbPut(key, { type: 'handle', handle });
      return { key, name: handle.name, kind: 'dir' };
    }
    const files = await pickViaInput(true);
    if (files.length === 0) return null;
    const folderName = files[0].webkitRelativePath.split('/')[0] || '文件夹';
    if (files.length > 300) throw new Error('这个文件夹里的文件太多（上限 300 个）');
    const key = newKey();
    await idbPut(key, {
      type: 'dir',
      files: files.slice(0, 300).map((file) => ({
        name: file.name,
        path: file.webkitRelativePath || file.name,
        file,
      })),
    });
    return { key, name: folderName, kind: 'dir' };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    throw error;
  }
}

/** 句柄的读权限可能过期，需要用户手势时再要一次 */
async function ensureRead(handle: FileSystemHandle): Promise<boolean> {
  const withPermission = handle as FileSystemHandle & {
    queryPermission?: (desc: { mode: 'read' }) => Promise<PermissionState>;
    requestPermission?: (desc: { mode: 'read' }) => Promise<PermissionState>;
  };
  if (!withPermission.queryPermission) return true;
  const state = await withPermission.queryPermission({ mode: 'read' });
  if (state === 'granted') return true;
  if (state === 'denied') return false;
  const next = await withPermission.requestPermission?.({ mode: 'read' });
  return next === 'granted';
}

export interface LocalEntry {
  name: string;
  kind: LocalKind;
  size?: number;
  /** 子文件在文件夹里的名字，打开时传回 openLocalChild */
  path?: string;
}

/** 打开新标签页；window.open 带 noopener 时恒返回 null，所以这里手动断掉 opener 来判定是否被拦截 */
async function openUrl(url: string): Promise<boolean> {
  if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
    try {
      await chrome.tabs.create({ url });
      return true;
    } catch {
      return false;
    }
  }
  const opened = window.open(url, '_blank');
  if (!opened) return false;
  try {
    opened.opener = null;
  } catch {
    // 跨源窗口改不了 opener 就算了
  }
  return true;
}

/** 打开一个已保存的文件；HTML 也走浏览器渲染 */
export async function openLocalFile(key: string): Promise<{ ok: boolean; message?: string; html?: boolean }> {
  const entry = await idbGet(key);
  if (!entry) return { ok: false, message: '文件引用已失效，请重新添加' };

  let file: File | null = null;
  if (entry.type === 'handle') {
    const handle = entry.handle as FileSystemFileHandle;
    if (!(await ensureRead(handle))) return { ok: false, message: '没有读取这个文件的权限' };
    file = await handle.getFile();
  } else if (entry.type === 'file') {
    file = entry.file;
  }
  if (!file) return { ok: false, message: '这是一个文件夹' };

  const html = /\.html?$/i.test(file.name) || file.type === 'text/html';
  const url = URL.createObjectURL(file);
  const ok = await openUrl(url);
  // 给浏览器留出读取时间；blob 一旦撤销，标签页就会白屏
  window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
  if (!ok) return { ok: false, message: '浏览器拦截了新标签页' };
  return { ok: true, html };
}

/** 打开文件夹里的某个文件（浏览器兜底模式直接持有 File） */
export async function openLocalChild(folderKey: string, name: string): Promise<{ ok: boolean; message?: string; html?: boolean }> {
  const entry = await idbGet(folderKey);
  if (!entry) return { ok: false, message: '文件夹引用已失效，请重新添加' };
  if (entry.type === 'dir') {
    const target = entry.files.find((item) => item.name === name);
    if (!target) return { ok: false, message: '文件不在这个文件夹里' };
    const url = URL.createObjectURL(target.file);
    const ok = await openUrl(url);
    window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
    return { ok, html: /\.html?$/i.test(name), message: ok ? undefined : '浏览器拦截了新标签页' };
  }
  if (entry.type !== 'handle') return { ok: false, message: '这不是文件夹' };
  const dir = entry.handle as FileSystemDirectoryHandle;
  if (!(await ensureRead(dir))) return { ok: false, message: '没有读取这个文件夹的权限' };
  try {
    const child = await dir.getFileHandle(name);
    const file = await child.getFile();
    const url = URL.createObjectURL(file);
    const ok = await openUrl(url);
    window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
    return { ok, html: /\.html?$/i.test(name), message: ok ? undefined : '浏览器拦截了新标签页' };
  } catch {
    return { ok: false, message: '文件可能已被移动或删除' };
  }
}

/** 列出文件夹内容（最多 60 项，按名称排序，文件夹在前） */
export async function listLocalFolder(key: string): Promise<LocalEntry[]> {
  const entry = await idbGet(key);
  if (!entry) throw new Error('文件夹引用已失效，请重新添加');
  if (entry.type === 'dir') {
    return entry.files
      .slice(0, 60)
      .map((item) => ({ name: item.name, kind: 'file' as const, path: item.path, size: item.file.size }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  if (entry.type !== 'handle') throw new Error('这不是文件夹');
  const dir = entry.handle as FileSystemDirectoryHandle;
  if (!(await ensureRead(dir))) throw new Error('没有读取这个文件夹的权限');
  const out: LocalEntry[] = [];
  const iterable = dir as FileSystemDirectoryHandle & {
    entries: () => AsyncIterableIterator<[string, FileSystemHandle]>;
  };
  for await (const [name, handle] of iterable.entries()) {
    out.push({ name, kind: handle.kind === 'directory' ? 'dir' : 'file' });
    if (out.length >= 60) break;
  }
  return out.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'dir' ? -1 : 1));
}

export async function removeLocalEntry(key: string): Promise<void> {
  try {
    await idbDelete(key);
  } catch {
    // 引用删不掉不影响界面，下次重新添加即可
  }
}

/** 手动输入 file:/// 路径时用这条；需要 Edge 里允许扩展访问文件网址 */
export async function openFilePath(path: string): Promise<{ ok: boolean; message?: string }> {
  const normalized = path.replace(/\\/g, '/').replace(/^file:\/\/\/?/i, '');
  const url = `file:///${normalized}`;
  if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
    try {
      await chrome.tabs.create({ url });
      return { ok: true };
    } catch {
      return { ok: false, message: 'Edge 拦住了 file://，到扩展详情里打开「允许访问文件网址」' };
    }
  }
  const opened = window.open(url, '_blank');
  return { ok: Boolean(opened), message: opened ? undefined : '浏览器拦住了 file:// 链接' };
}

export const fileNameOf = (path: string): string => path.split(/[\\/]/).pop() || path;

export const extOf = (name: string): string => {
  const index = name.lastIndexOf('.');
  return index > 0 ? name.slice(index + 1).toLowerCase().slice(0, 4) : '';
};