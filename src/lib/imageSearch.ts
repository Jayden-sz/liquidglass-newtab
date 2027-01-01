/**
 * 以图搜图：把本地图片直接 POST 给搜索引擎的公开上传端点。
 * - Google Lens: lens.google.com/upload，字段 encoded_image，跟随 302 拿结果页
 * - 百度识图: graph.baidu.com/upload，返回 JSON.data.url
 * 两个域都写进 manifest 的 host_permissions，否则扩展页会被 CORS 拦下。
 */

import type { SearchImage } from './imageDrop';
import type { ImageSearchProvider } from './searchEngines';

function dataUrlToBlob(dataUrl: string): Blob {
  const split = dataUrl.split(',');
  const meta = split[0] ?? '';
  const mime = /data:([^;]+)/.exec(meta)?.[1] ?? 'image/jpeg';
  const binary = atob(split[1] ?? '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function isWebUrl(url: string): boolean {
  try {
    const protocol = new URL(url).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

function openTab(url: string): Promise<boolean> {
  if (!isWebUrl(url)) return Promise.resolve(false);
  if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
    return new Promise((resolve) => {
      try {
        chrome.tabs.create({ url, active: true }, () => resolve(!chrome.runtime?.lastError));
      } catch {
        resolve(false);
      }
    });
  }
  try {
    // 不带 noopener 才能拿到返回值判断是否被拦截，随后立即切断 opener
    const popup = window.open(url, '_blank');
    if (!popup) return Promise.resolve(false);
    try {
      popup.opener = null;
    } catch {
      // 跨源窗口可能拒绝修改 opener
    }
    return Promise.resolve(true);
  } catch {
    return Promise.resolve(false);
  }
}

export interface ReverseSearchResult {
  ok: boolean;
  url?: string;
  detail?: string;
}

function fileName(image: SearchImage): string {
  return image.name || `image.${image.type === 'image/png' ? 'png' : 'jpg'}`;
}

async function googleLens(image: SearchImage): Promise<string> {
  const body = new FormData();
  body.append('encoded_image', dataUrlToBlob(image.dataUrl), fileName(image));
  const response = await fetch('https://lens.google.com/upload', {
    method: 'POST',
    body,
    redirect: 'follow',
    credentials: 'omit',
  });
  if (!response.ok) throw new Error(`Google Lens 返回 ${response.status}`);
  const finalUrl = response.url;
  if (/^https:\/\/lens\.google\.com\//i.test(finalUrl)) return finalUrl;
  // 少数地区会跳到 google.com 的搜索结果，仍然可用
  if (/^https:\/\/www\.google\.com\//i.test(finalUrl)) return finalUrl;
  return 'https://lens.google.com/';
}

async function baiduImage(image: SearchImage): Promise<string> {
  const body = new FormData();
  body.append('image', dataUrlToBlob(image.dataUrl), fileName(image));
  body.append('tn', 'pc');
  body.append('from', 'pc');
  body.append('image_source', 'PC_UPLOAD_SEARCH_FILE');
  const response = await fetch('https://graph.baidu.com/upload', {
    method: 'POST',
    body,
    credentials: 'omit',
  });
  if (!response.ok) throw new Error(`百度识图返回 ${response.status}`);
  const payload = (await response.json()) as { status?: number; data?: { url?: string } };
  const url = payload?.data?.url;
  if (payload?.status !== 0 || typeof url !== 'string' || !/^https:\/\//i.test(url)) {
    throw new Error('百度识图没有返回结果地址');
  }
  return url;
}

export async function searchByImage(
  provider: ImageSearchProvider,
  image: SearchImage,
): Promise<ReverseSearchResult> {
  try {
    const url = provider === 'google-lens' ? await googleLens(image) : await baiduImage(image);
    const opened = await openTab(url);
    return opened
      ? { ok: true, url }
      : { ok: false, detail: '浏览器拦住了新标签页，请允许后重试' };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      detail:
        provider === 'google-lens'
          ? `Google Lens 上传失败：${detail}。请确认网络可以访问 lens.google.com`
          : `百度识图上传失败：${detail}。请稍后再试`,
    };
  }
}
