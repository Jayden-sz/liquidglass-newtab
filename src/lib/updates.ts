/** 手动检查更新：只访问公开的 GitHub Releases API，不发送任何本机数据。 */

export const RELEASE_REPO = 'Jayden-sz/liquidglass-newtab';
export const RELEASES_PAGE = `https://github.com/${RELEASE_REPO}/releases/latest`;
export const LATEST_RELEASE_API = `https://api.github.com/repos/${RELEASE_REPO}/releases/latest`;
export const FALLBACK_VERSION = '2.1.3';
export const RELEASE_DOWNLOAD_NAME = 'dist.zip';
const CHECK_TIMEOUT_MS = 9000;

export type UpdateErrorCode = 'network' | 'timeout' | 'rate_limit' | 'not_found' | 'invalid' | 'http';

export class UpdateCheckError extends Error {
  code: UpdateErrorCode;
  status?: number;

  constructor(code: UpdateErrorCode, status?: number) {
    super(code);
    this.name = 'UpdateCheckError';
    this.code = code;
    this.status = status;
  }
}

export interface UpdateResult {
  current: string;
  latest: string;
  hasUpdate: boolean;
  releaseUrl: string;
  downloadUrl: string;
  releaseName: string | null;
}

interface ReleaseAssetLike {
  name?: unknown;
  browser_download_url?: unknown;
}

interface ReleaseLike {
  tag_name?: unknown;
  name?: unknown;
  html_url?: unknown;
  assets?: unknown;
}

interface ParsedVersion {
  core: number[];
  pre: string[];
}

export function normalizeVersion(value: string): string {
  const trimmed = String(value ?? '').trim().replace(/^v/i, '');
  return /^\d+(?:\.\d+){0,3}(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(trimmed) ? trimmed : '';
}

function parseVersion(value: string): ParsedVersion | null {
  const matched = /^(\d+(?:\.\d+){0,3})(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(normalizeVersion(value));
  if (!matched) return null;
  const core = matched[1].split('.').map((part) => Number(part));
  while (core.length < 4) core.push(0);
  return { core, pre: matched[2] ? matched[2].split('.') : [] };
}

function comparePrerelease(left: string[], right: string[]): number {
  if (left.length === 0 && right.length === 0) return 0;
  if (left.length === 0) return 1;
  if (right.length === 0) return -1;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const a = left[index];
    const b = right[index];
    if (a == null) return -1;
    if (b == null) return 1;
    const aNumeric = /^\d+$/.test(a);
    const bNumeric = /^\d+$/.test(b);
    if (aNumeric && bNumeric) {
      const diff = Number(a) - Number(b);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    } else if (aNumeric !== bNumeric) {
      return aNumeric ? -1 : 1;
    } else if (a !== b) {
      return a > b ? 1 : -1;
    }
  }
  return 0;
}

/** 语义化版本比较：a > b 返回 1，相等 0，a < b 返回 -1；非法版本按 0 处理 */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a) ?? { core: [0, 0, 0, 0], pre: [] };
  const right = parseVersion(b) ?? { core: [0, 0, 0, 0], pre: [] };
  for (let index = 0; index < 4; index += 1) {
    const diff = left.core[index] - right.core[index];
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return comparePrerelease(left.pre, right.pre);
}

/** 更新链接只接受不带账号信息的 HTTPS 地址，避免把用户导向明文或伪装的下载源 */
function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

const isAbortError = (error: unknown): boolean =>
  Boolean(error && typeof error === 'object' && 'name' in error && (error as { name?: string }).name === 'AbortError');

export function evaluateRelease(currentVersion: string, release: ReleaseLike): UpdateResult {
  const latest = normalizeVersion(typeof release?.tag_name === 'string' ? release.tag_name : '');
  if (!latest) throw new UpdateCheckError('invalid');
  const current = normalizeVersion(currentVersion) || '0.0.0';
  const releaseUrl = safeHttpsUrl(release.html_url) ?? RELEASES_PAGE;
  const assets = Array.isArray(release.assets) ? (release.assets as ReleaseAssetLike[]) : [];
  const preferred = assets.find((asset) => asset && asset.name === RELEASE_DOWNLOAD_NAME && safeHttpsUrl(asset.browser_download_url));
  const first = assets.find((asset) => asset && safeHttpsUrl(asset.browser_download_url));
  const downloadUrl = safeHttpsUrl(preferred?.browser_download_url) ?? safeHttpsUrl(first?.browser_download_url) ?? releaseUrl;
  return {
    current,
    latest,
    hasUpdate: compareVersions(latest, current) > 0,
    releaseUrl,
    downloadUrl,
    releaseName: typeof release.name === 'string' && release.name.trim() ? release.name.trim().slice(0, 80) : null,
  };
}

export async function checkForUpdate(
  currentVersion: string,
  fetchImpl: typeof fetch = fetch,
): Promise<UpdateResult> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
  try {
    const response = await fetchImpl(LATEST_RELEASE_API, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'omit',
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status === 403 || response.status === 429) throw new UpdateCheckError('rate_limit', response.status);
      if (response.status === 404) throw new UpdateCheckError('not_found', response.status);
      throw new UpdateCheckError('http', response.status);
    }
    let payload: ReleaseLike;
    try {
      payload = (await response.json()) as ReleaseLike;
    } catch (error) {
      if (isAbortError(error)) throw new UpdateCheckError('timeout');
      throw new UpdateCheckError('invalid', response.status);
    }
    if (!payload || typeof payload !== 'object') throw new UpdateCheckError('invalid', response.status);
    return evaluateRelease(currentVersion, payload);
  } catch (error) {
    if (error instanceof UpdateCheckError) throw error;
    if (isAbortError(error)) throw new UpdateCheckError('timeout');
    throw new UpdateCheckError('network');
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export function getCurrentVersion(): string {
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.getManifest) {
      const version = normalizeVersion(chrome.runtime.getManifest().version ?? '');
      if (version) return version;
    }
  } catch {
    // 单元测试或页面上下文没有 chrome.runtime 时走构建版本兜底
  }
  return FALLBACK_VERSION;
}