/**
 * 新标签页打开工具：扩展环境用 chrome.tabs，纯浏览器预览退回 window.open。
 * 多站同搜只让第一个结果抢占前台，其余留在后台，避免连续跳焦点。
 */

export interface OpenTabsResult {
  opened: number;
  failed: number;
  tabIds: number[];
}

/** 权限晚到后重新载入已打开的 AI 标签页：URL 里仍带 lg_pending 参数，动态注册的桥接脚本会接管填词 */
export function reloadTabs(tabIds: number[]): void {
  if (typeof chrome === 'undefined' || !chrome.tabs?.reload) return;
  for (const tabId of tabIds) {
    try {
      chrome.tabs.reload(tabId, {}, () => {
        void chrome.runtime?.lastError;
      });
    } catch {
      // 标签页已被关闭或上下文失效
    }
  }
}

function createViaChrome(url: string, active: boolean): Promise<number | null> {
  return new Promise((resolve) => {
    try {
      chrome.tabs.create({ url, active }, (tab) => {
        const error = chrome.runtime?.lastError;
        resolve(error ? null : tab?.id ?? null);
      });
    } catch {
      resolve(null);
    }
  });
}

function activateViaChrome(tabId: number): Promise<void> {
  return new Promise((resolve) => {
    try {
      chrome.tabs.update(tabId, { active: true }, () => resolve());
    } catch {
      resolve();
    }
  });
}

export async function openUrlsInTabs(
  urls: string[],
  options: { activeFirst?: boolean } = {},
): Promise<OpenTabsResult> {
  const unique = [...new Set(urls.filter(Boolean))];
  const activeFirst = options.activeFirst !== false;
  let opened = 0;
  let failed = 0;
  const tabIds: number[] = [];

  if (typeof chrome !== 'undefined' && !!chrome.tabs) {
    // 多站时先把所有标签页放到后台，最后再激活第一个：
    // 否则第一个标签页抢到前台后，新标签页可能被浏览器节流，后面的标签就开不出来。
    const activateWhileCreating = activeFirst && unique.length === 1;
    for (const url of unique) {
      const tabId = await createViaChrome(url, activateWhileCreating);
      if (tabId != null) {
        opened += 1;
        tabIds.push(tabId);
      } else {
        failed += 1;
      }
    }
    if (activeFirst && tabIds.length > 0 && !activateWhileCreating) {
      await activateViaChrome(tabIds[0]);
    }
    return { opened, failed, tabIds };
  }

  for (let index = 0; index < unique.length; index += 1) {
    try {
      const popup = window.open(unique[index], '_blank', 'noopener,noreferrer');
      if (popup) opened += 1;
      else failed += 1;
    } catch {
      failed += 1;
    }
  }
  return { opened, failed, tabIds };
}