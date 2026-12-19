/** 本地音乐库：音频/视频大文件放 IndexedDB，元信息与封面小图放 store。 */

import { readId3 } from './id3';

const DB_NAME = 'liquidglass-music';
const DB_VERSION = 1;
const TRACKS = 'tracks';
const COVERS = 'covers';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const pending = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(error instanceof Error ? error : new Error('音乐库打不开'));
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(TRACKS)) db.createObjectStore(TRACKS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(COVERS)) db.createObjectStore(COVERS, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('音乐库打不开'));
    request.onblocked = () => reject(new Error('音乐库被其它页面占用'));
  });
  dbPromise = pending;
  // 打开失败（隐私模式、被占用等）时清掉缓存，下次操作还能重试
  pending.catch(() => {
    if (dbPromise === pending) dbPromise = null;
  });
  return pending;
}

async function write(store: string, value: unknown): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('写入音乐库失败'));
    tx.onabort = () => reject(tx.error ?? new Error('写入音乐库被取消'));
  });
}

async function read<T>(store: string, key: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const request = tx.objectStore(store).get(key);
    request.onsuccess = () => resolve((request.result as T | undefined) ?? null);
    request.onerror = () => reject(request.error ?? new Error('读取音乐库失败'));
  });
}

async function remove(store: string, key: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('删除失败'));
  });
}

export function saveTrackBlob(id: string, blob: Blob): Promise<void> {
  return write(TRACKS, { id, blob });
}

export async function loadTrackBlob(id: string): Promise<Blob | null> {
  const record = await read<{ blob?: Blob }>(TRACKS, id);
  return record?.blob instanceof Blob ? record.blob : null;
}

export function saveCoverVideo(id: string, blob: Blob): Promise<void> {
  return write(COVERS, { id, blob });
}

export async function loadCoverVideo(id: string): Promise<Blob | null> {
  const record = await read<{ blob?: Blob }>(COVERS, id);
  return record?.blob instanceof Blob ? record.blob : null;
}

export async function deleteTrackData(id: string): Promise<void> {
  await Promise.all([remove(TRACKS, id).catch(() => undefined), remove(COVERS, id).catch(() => undefined)]);
}

export async function clearMusicData(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([TRACKS, COVERS], 'readwrite');
    tx.objectStore(TRACKS).clear();
    tx.objectStore(COVERS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('清空音乐库失败'));
  });
}

export const AUDIO_EXTENSIONS = ['mp3', 'wav', 'flac', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'weba', 'webm', 'mp4', 'm4v', 'mov'];

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return '';
  return name.slice(dot + 1).toLowerCase();
}

export function isMusicFile(file: File): boolean {
  return file.type.startsWith('audio/') || file.type.startsWith('video/') || AUDIO_EXTENSIONS.includes(extensionOf(file.name));
}

export function isVideoFile(file: File): boolean {
  return file.type.startsWith('video/') || ['mp4', 'm4v', 'mov', 'webm'].includes(extensionOf(file.name));
}

/** 播放器时长：浏览器能解就取，取不到先记 0，播放时再用 loadedmetadata 补 */
export function readDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = document.createElement('audio');
    let settled = false;
    let timer = 0;
    const done = (value: number) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      audio.removeAttribute('src');
      audio.load();
      resolve(Number.isFinite(value) && value > 0 ? Math.round(value) : 0);
    };
    timer = window.setTimeout(() => done(0), 6000);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      done(audio.duration);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      done(0);
    };
    audio.src = url;
  });
}

/** 封面缩到 160px，避免把整张专辑图写进设置存储 */
export async function coverThumb(blob: Blob): Promise<string | undefined> {
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, 160 / Math.max(1, bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) return undefined;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL('image/webp', 0.82);
  } catch {
    return undefined;
  }
}

/** 视频封面：抓第一帧当列表缩略图 */
export function captureVideoFrame(file: File): Promise<{ cover?: string; duration: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    let settled = false;
    let timer = 0;
    const done = (result: { cover?: string; duration: number }) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      video.removeAttribute('src');
      video.load();
      resolve(result);
    };
    timer = window.setTimeout(() => done({ duration: 0 }), 6000);
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.onloadeddata = () => {
      try {
        video.currentTime = Math.min(0.2, (video.duration || 1) / 10);
      } catch {
        // 某些编码不支持 seek，直接抓当前帧
      }
    };
    video.onseeked = () => {
      try {
        const scale = Math.min(1, 160 / Math.max(1, video.videoWidth, video.videoHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        const context = canvas.getContext('2d');
        context?.drawImage(video, 0, 0, canvas.width, canvas.height);
        const cover = context ? canvas.toDataURL('image/webp', 0.8) : undefined;
        window.clearTimeout(timer);
        done({ cover, duration: Math.round(video.duration || 0) });
      } catch {
        window.clearTimeout(timer);
        done({ duration: Math.round(video.duration || 0) });
      }
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      done({ duration: 0 });
    };
    video.src = url;
  });
}

export interface ExtractedTrack {
  title: string;
  artist: string;
  album?: string;
  duration: number;
  format: string;
  cover?: string;
  videoCover: boolean;
}

export async function extractTrack(file: File): Promise<ExtractedTrack> {
  const format = extensionOf(file.name) || file.type.split('/')[1] || 'audio';
  const base = file.name.replace(/\.[^.]+$/, '').trim() || '未命名音频';
  const video = isVideoFile(file);
  let title = base;
  let artist = video ? '本地视频' : '本地文件';
  let album: string | undefined;
  let cover: string | undefined;

  if (!video && format === 'mp3') {
    try {
      const tags = await readId3(file);
      if (tags.title) title = tags.title;
      if (tags.artist) artist = tags.artist;
      album = tags.album;
      if (tags.cover) cover = await coverThumb(tags.cover);
    } catch {
      // 标签坏了不影响播放，退回文件名
    }
  }

  if (video) {
    const frame = await captureVideoFrame(file);
    cover = frame.cover;
    return { title, artist, duration: frame.duration, format, cover, videoCover: true };
  }

  return { title, artist, album, duration: await readDuration(file), format, cover, videoCover: false };
}