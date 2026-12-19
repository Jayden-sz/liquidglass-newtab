/**
 * 动态壁纸预处理：校验时长/体积，抽第一帧做 poster，并算平均亮度。
 * 视频本体不在这里压缩，交给 IndexedDB；新标签页直接播放本地 Blob。
 */

import { luminanceOf } from './image';

export interface PreparedVideo {
  name: string;
  poster: string | null;
  luminance: number;
  width: number;
  height: number;
  duration: number;
  bytes: number;
}

const VIDEO_TYPES = /^video\//i;
const MAX_BYTES = 120 * 1024 * 1024;

function waitEvent(target: EventTarget, event: string, timeout = 8000): Promise<void> {
  return new Promise((resolve) => {
    let timer = 0;
    const done = () => {
      target.removeEventListener(event, done);
      window.clearTimeout(timer);
      resolve();
    };
    target.addEventListener(event, done, { once: true });
    timer = window.setTimeout(done, timeout);
  });
}

function capturePoster(video: HTMLVideoElement): { poster: string | null; luminance: number; width: number; height: number } {
  const width = video.videoWidth || 1280;
  const height = video.videoHeight || 720;
  const scale = Math.min(1, 960 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { poster: null, luminance: 0.16, width, height };
  try {
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  } catch {
    return { poster: null, luminance: 0.16, width, height };
  }
  let poster: string | null = null;
  try {
    poster = canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    poster = null;
  }
  return { poster, luminance: luminanceOf(canvas), width, height };
}

export async function prepareVideo(file: File): Promise<PreparedVideo> {
  if (!VIDEO_TYPES.test(file.type) && !/\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name)) {
    throw new Error('请选择 MP4 / WebM / MOV 视频文件');
  }
  if (file.size > MAX_BYTES) throw new Error('视频超过 120MB，请先压缩到更小的文件');

  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = url;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    video.load();
    await waitEvent(video, 'loadeddata');
    if (!video.videoWidth || !video.videoHeight) throw new Error('视频没有可解码的画面，可能是不受支持的编码');
    if (Number.isFinite(video.duration) && video.duration < 0.4) throw new Error('视频太短，至少需要 0.4 秒');

    // 有些视频首帧是黑场，往后挪一点再抽帧；失败就退回当前位置
    const target = Number.isFinite(video.duration) ? Math.min(0.15, video.duration / 3) : 0;
    if (target > 0 && video.currentTime < target) {
      video.currentTime = target;
      await waitEvent(video, 'seeked', 2500);
    }
    const captured = capturePoster(video);
    return {
      name: file.name || '动态壁纸',
      poster: captured.poster,
      luminance: captured.luminance,
      width: captured.width,
      height: captured.height,
      duration: Number.isFinite(video.duration) ? video.duration : 0,
      bytes: file.size,
    };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

export interface VideoMeta {
  duration: number;
  width: number;
  height: number;
}

async function loadSeekableVideo(blob: Blob): Promise<{ video: HTMLVideoElement; url: string }> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.src = url;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.load();
  await waitEvent(video, 'loadedmetadata');
  return { video, url };
}

function releaseVideo(video: HTMLVideoElement, url: string) {
  video.pause();
  video.removeAttribute('src');
  video.load();
  URL.revokeObjectURL(url);
}

export async function getVideoMeta(blob: Blob): Promise<VideoMeta> {
  const { video, url } = await loadSeekableVideo(blob);
  try {
    return {
      duration: Number.isFinite(video.duration) ? video.duration : 0,
      width: video.videoWidth || 1280,
      height: video.videoHeight || 720,
    };
  } finally {
    releaseVideo(video, url);
  }
}

export interface CapturedFrame {
  dataUrl: string;
  width: number;
  height: number;
  time: number;
}

/** 按 0–1 的比例从视频中截取一帧，生成适合做启动图的高质量静态图 */
export async function captureVideoFrame(blob: Blob, ratio: number): Promise<CapturedFrame> {
  const { video, url } = await loadSeekableVideo(blob);
  try {
    await waitEvent(video, 'loadeddata', 4000);
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const clamp = Math.min(1, Math.max(0, ratio));
    const time = duration > 0 ? Math.max(0, Math.min(duration - 0.05, duration * clamp)) : 0;
    if (time > 0) {
      video.currentTime = time;
      await waitEvent(video, 'seeked', 4000);
    }
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    const scale = Math.min(1, 1280 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器无法创建画布');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return {
      dataUrl: canvas.toDataURL('image/jpeg', 0.82),
      width: canvas.width,
      height: canvas.height,
      time,
    };
  } finally {
    releaseVideo(video, url);
  }
}
