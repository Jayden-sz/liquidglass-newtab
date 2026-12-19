/**
 * 权限台账（UI 侧）与可选权限申请。
 * 默认权限、可选权限、主机、内容脚本、网络端点、存储位置全部来自根目录 permissions-ledger.json，
 * 设置页、欢迎层与 README 渲染同一份数据；构建前由 tools/verify-permissions.mjs 校验与 manifest 一致。
 */
import rawLedger from '../../permissions-ledger.json';
import { supports } from './compat';
import type { AiTarget, ImageSearchProvider } from './searchEngines';
import type { AppLocale } from '../i18n';

export interface Bilingual {
  'zh-CN': string;
  'en-US': string;
}

export interface LedgerPermission {
  id: string;
  group?: string;
  title?: Bilingual;
  purpose: Bilingual;
  degrade?: Bilingual;
  tradeoff?: Bilingual;
}

export interface LedgerHost {
  origin: string;
  service: string;
  group?: string;
  targets?: string[];
  providers?: string[];
  purpose: Bilingual;
}

export interface LedgerEndpoint {
  origin: string;
  service: string;
  endpoint: string;
  when: Bilingual;
  data: Bilingual;
}

export interface LedgerStorageEntry {
  location: string;
  keys: string[];
  what: Bilingual;
}

export interface LedgerContentScripts {
  id: string;
  files: string[];
  runAt: string;
  registration: string;
  requiresPermissions: string[];
  origins: string[];
  purpose: Bilingual;
  tradeoff: Bilingual;
}

export interface Ledger {
  schemaVersion: number;
  extensionVersion: string;
  updatedAt: string;
  permissions: LedgerPermission[];
  optionalPermissions: LedgerPermission[];
  hostPermissions: LedgerHost[];
  optionalHostPermissions: LedgerHost[];
  contentScripts: LedgerContentScripts;
  networkEndpoints: LedgerEndpoint[];
  storage: LedgerStorageEntry[];
  license: { project: string; file: string; notices: string };
}

export const ledger = rawLedger as unknown as Ledger;

/** 从台账双语字段里取当前语言文本，缺英文时回落中文 */
export function ledgerText(value: Bilingual | undefined, locale: AppLocale): string {
  if (!value) return '';
  return value[locale] || value['zh-CN'] || '';
}

/* ------------------------------------------------------------------ */
/* 可选权限：查询 / 申请 / 撤销                                          */
/* ------------------------------------------------------------------ */

function contains(query: chrome.permissions.Permissions): Promise<boolean> {
  if (!supports.permissions()) return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      chrome.permissions.contains(query, (result) => {
        // 读一下 lastError，避免控制台出现未检查错误
        void chrome.runtime?.lastError;
        resolve(Boolean(result));
      });
    } catch {
      resolve(false);
    }
  });
}

/** 某个可选权限是否已授予；非扩展环境（vite dev 预览）一律当作已授予，避免预览页被挡住 */
export function isPermissionGranted(permission: string): Promise<boolean> {
  if (!supports.permissions()) return Promise.resolve(true);
  return contains({ permissions: [permission] });
}

export function isOriginGranted(origin: string): Promise<boolean> {
  if (!supports.permissions()) return Promise.resolve(true);
  return contains({ origins: [origin] });
}

export async function areOriginsGranted(origins: string[]): Promise<boolean> {
  if (!origins.length) return true;
  if (!supports.permissions()) return true;
  for (const origin of origins) {
    if (!(await isOriginGranted(origin))) return false;
  }
  return true;
}

/**
 * 申请可选权限（必须在用户点击 / 按键的手势调用栈里同步发起）。
 * 返回是否全部授予；不支持 permissions API 的预览环境直接返回 true。
 */
export async function requestOptional(permissions: string[], origins: string[] = []): Promise<boolean> {
  if (!supports.permissions()) return true;
  try {
    const ok = await chrome.permissions.request({ permissions, origins });
    return Boolean(ok);
  } catch {
    return false;
  }
}

export async function removeOptional(permissions: string[], origins: string[] = []): Promise<boolean> {
  if (!supports.permissions()) return false;
  try {
    return Boolean(await chrome.permissions.remove({ permissions, origins }));
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* AI 桥接：按需申请 host + scripting，并动态注册内容脚本               */
/* ------------------------------------------------------------------ */

const CONTENT_SCRIPT_ORIGINS = ledger.contentScripts.origins;
const CONTENT_SCRIPT_ID = ledger.contentScripts.id;

export function aiOriginsForTargets(targets: AiTarget[]): string[] {
  const wanted = new Set<string>(targets);
  return ledger.optionalHostPermissions
    .filter((item) => item.group === 'ai' && (item.targets ?? []).some((target) => wanted.has(target)))
    .map((item) => item.origin);
}

export function imageOriginsForProvider(provider: ImageSearchProvider): string[] {
  return ledger.optionalHostPermissions
    .filter((item) => item.group === 'image' && (item.providers ?? []).includes(provider))
    .map((item) => item.origin);
}

let syncChain: Promise<void> = Promise.resolve();

/**
 * 让动态注册的 AI 桥接脚本与「已授予的 host 权限」保持一致：
 * 只把用户真正授权过的站点写进 matches，从不扩大到未授权站点。
 */
export function syncAiBridgeScripts(): Promise<void> {
  const run = async (): Promise<void> => {
    if (!supports.scripting()) return;
    const scriptingOk = await isPermissionGranted('scripting');
    if (!scriptingOk) return;
    const granted: string[] = [];
    for (const origin of CONTENT_SCRIPT_ORIGINS) {
      if (await isOriginGranted(origin)) granted.push(origin);
    }
    try {
      const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [CONTENT_SCRIPT_ID] });
      if (granted.length === 0) {
        if (existing.length > 0) await chrome.scripting.unregisterContentScripts({ ids: [CONTENT_SCRIPT_ID] });
        return;
      }
      const definition: chrome.scripting.RegisteredContentScript = {
        id: CONTENT_SCRIPT_ID,
        matches: granted,
        js: [...ledger.contentScripts.files],
        runAt: ledger.contentScripts.runAt as chrome.scripting.RegisteredContentScript['runAt'],
        persistAcrossSessions: true,
      };
      if (existing.length > 0) await chrome.scripting.updateContentScripts([definition]);
      else await chrome.scripting.registerContentScripts([definition]);
    } catch (error) {
      console.warn('[lg] 动态注册 AI 桥接脚本失败', error);
    }
  };
  // 串行执行，避免 onAdded / onRemoved 连续触发时两次注册互相覆盖
  syncChain = syncChain.then(run, run);
  return syncChain;
}

/**
 * 在用户手势里同步调用：申请 AI 桥接所需的可选权限（scripting + 目标站点 host）。
 * 已授权时 chrome.permissions.request 会立即返回 true，不会弹窗。
 * 返回 Promise 表示最终是否已授权；调用方可以自行决定等待多久。
 */
export function requestAiBridge(origins: string[]): Promise<boolean> {
  const wanted = [...new Set(origins)];
  if (wanted.length === 0) return Promise.resolve(true);
  if (!supports.permissions()) return Promise.resolve(true);
  const needsScripting = wanted.some((origin) => CONTENT_SCRIPT_ORIGINS.includes(origin));
  const permissions = needsScripting ? ['scripting'] : [];
  const request = (async () => {
    try {
      const ok = await chrome.permissions.request({ permissions, origins: wanted });
      if (ok) await syncAiBridgeScripts();
      return Boolean(ok);
    } catch {
      return false;
    }
  })();
  // 申请成功后同步一次脚本（已包含在上面，这里兜底处理 request 被拒绝时残留的旧注册）
  void request.then((ok) => {
    if (!ok) void syncAiBridgeScripts();
  });
  return request;
}

/** 订阅权限增减（浏览器地址栏/设置页撤销权限时同步脚本与 UI）；返回取消函数 */
export function watchPermissions(onChange: () => void): () => void {
  if (typeof chrome === 'undefined' || !chrome.permissions?.onAdded) return () => undefined;
  const handler = () => {
    void syncAiBridgeScripts();
    onChange();
  };
  const onAdded = chrome.permissions.onAdded as unknown as { addListener(cb: () => void): void; removeListener(cb: () => void): void };
  const onRemoved = chrome.permissions.onRemoved as unknown as { addListener(cb: () => void): void; removeListener(cb: () => void): void };
  onAdded.addListener(handler);
  onRemoved.addListener(handler);
  return () => {
    try {
      onAdded.removeListener(handler);
      onRemoved.removeListener(handler);
    } catch {
      // 扩展上下文失效时忽略
    }
  };
}