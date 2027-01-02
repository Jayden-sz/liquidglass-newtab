import { AI_BASE_URLS, MULTI_SEARCH_LIMIT, type AiTarget } from './searchEngines';
import { storageRemove, storageSet } from './storage';
import { openUrlsInTabs, type OpenTabsResult } from './openTabs';
import type { SearchImage } from './imageDrop';

/** 旧版单对象键：桥接脚本仍兼容，新写入一律走 lg.aiPending.<id> */
export const AI_PENDING_KEY = 'lg.aiPending';
/** 每个标签页一条待发送记录，互不覆盖；桥接脚本只删除自己的那条 */
export const AI_PENDING_PREFIX = 'lg.aiPending.';

export interface AiPending {
  id: string;
  target: AiTarget;
  query: string;
  image: SearchImage | null;
  /** 图片附加后等待上传稳定的毫秒数；由目标站点决定，DeepSeek 默认 5 秒 */
  imageWaitMs?: number;
  createdAt: number;
}

/** 各 AI 网页端附加图片后的默认等待时长：上传预览出现不等于文件已传完 */
export const AI_IMAGE_UPLOAD_WAIT_MS: Record<AiTarget, number> = {
  deepseek: 5000,
  doubao: 3000,
  'doubao-work': 3000,
  wenxin: 2800,
  yuanbao: 3000,
  kimi: 3000,
  qianwen: 3000,
};

export function imageUploadWaitMs(target: AiTarget, hasImage: boolean): number {
  if (!hasImage) return 0;
  return AI_IMAGE_UPLOAD_WAIT_MS[target] ?? 2800;
}

function createPendingId(target: AiTarget): string {
  return `${target}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function pendingUrl(target: AiTarget, id: string): string {
  const url = new URL(AI_BASE_URLS[target]);
  url.searchParams.set('lg_pending', id);
  url.searchParams.set('lg_target', target);
  return url.toString();
}

/** N10：每个已选 AI 引擎独立一条 pending/标签页，即使两个自定义引擎指向同一 target 也不合并 */
function uniqueTargets(targets: AiTarget[]): AiTarget[] {
  return targets.slice(0, MULTI_SEARCH_LIMIT);
}

/**
 * 一次把同一个问题分发给多个 AI 网页端。
 * 每条 pending 独立存储，多个标签页同时读取时不会互相覆盖。
 */
export async function openAiTargets(
  targets: AiTarget[],
  query: string,
  image: SearchImage | null,
): Promise<OpenTabsResult> {
  const list = uniqueTargets(targets);
  if (list.length === 0) return { opened: 0, failed: 0, tabIds: [] };

  const createdAt = Date.now();
  const pendings: Record<string, AiPending> = {};
  const urls: string[] = [];

  for (const target of list) {
    const id = createPendingId(target);
    pendings[`${AI_PENDING_PREFIX}${id}`] = {
      id,
      target,
      query,
      image,
      imageWaitMs: imageUploadWaitMs(target, Boolean(image)),
      createdAt,
    };
    urls.push(pendingUrl(target, id));
  }

  await storageSet(pendings);
  return openUrlsInTabs(urls, { activeFirst: true });
}

/** 单目标兼容包装：图片、自定义 AI 引擎等旧调用继续可用；返回结果里带 tabIds 便于授权晚到后重载 */
export async function openAiTarget(
  target: AiTarget,
  query: string,
  image: SearchImage | null,
): Promise<OpenTabsResult> {
  return openAiTargets([target], query, image);
}

/** 清理当前标签页自己的 pending；旧版单对象键只在不属于其他标签页时删除 */
export async function clearAiPending(id: string): Promise<void> {
  await storageRemove([`${AI_PENDING_PREFIX}${id}`]);
}