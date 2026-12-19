/**
 * 动态壁纸视频存储。
 * chrome.storage.local 只有 10MB 左右，视频动辄几十 MB，所以 Blob 单独放
 * IndexedDB；设置里只持久化名字、首帧 poster 和平均亮度。
 *
 * 支持最多 3 段视频：第一个沿用历史键 `bg-video`（老数据免迁移），
 * 之后按 `bg-video:<id>` 隔离，删除单个不影响其它。
 */

const DB_NAME = 'liquidglass-media';
const DB_VERSION = 1;
const STORE = 'backgrounds';
const LEGACY_KEY = 'bg-video';

function keyOf(id: string): string {
  return id === 'v1' ? LEGACY_KEY : `${LEGACY_KEY}:${id}`;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      // onblocked 之后 onsuccess 仍可能补发：已经给过结果就把迟到的连接关掉，防止泄漏
      if (settled) {
        db?.close();
        return;
      }
      settled = true;
      resolve(db);
    };
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => finish(request.result);
    request.onerror = () => finish(null);
    request.onblocked = () => finish(null);
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T | null> {
  return new Promise((resolve) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

export async function putBackgroundVideo(blob: Blob, id = 'v1'): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(blob, keyOf(id));
    return await new Promise<boolean>((resolve) => {
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
  } catch {
    return false;
  } finally {
    db.close();
  }
}

export async function getBackgroundVideo(id = 'v1'): Promise<Blob | null> {
  const db = await openDb();
  if (!db) return null;
  try {
    const tx = db.transaction(STORE, 'readonly');
    const result = await requestToPromise<Blob>(tx.objectStore(STORE).get(keyOf(id)));
    return result instanceof Blob ? result : null;
  } catch {
    return null;
  } finally {
    db.close();
  }
}

export async function deleteBackgroundVideo(id = 'v1'): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(keyOf(id));
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // 清不掉也不影响下次覆盖写入
  } finally {
    db.close();
  }
}

/** 清空全部视频：仅用于「恢复默认背景」这类明确动作 */
export async function clearBackgroundVideos(ids: string[]): Promise<void> {
  await Promise.all(ids.map((id) => deleteBackgroundVideo(id)));
}