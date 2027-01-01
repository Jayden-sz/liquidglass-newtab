/**
 * DeepSeek 状态：官方只提供「余额查询」接口，没有 Token 用量接口。
 * 已填写 API Key 时展示真实余额与可用性；未填写时不生成模拟数据。
 */

export interface BalanceInfo {
  currency: string;
  total: string;
  granted: string;
  topped: string;
}

export interface BalanceSnapshot {
  available: boolean;
  infos: BalanceInfo[];
  checkedAt: number;
}

export const DEFAULT_DEEPSEEK_BASE_URL = 'https://api.deepseek.com';

interface RawBalance {
  is_available?: boolean;
  balance_infos?: Array<{
    currency?: string;
    total_balance?: string;
    granted_balance?: string;
    topped_up_balance?: string;
  }>;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * 校验并规范化余额接口的基地址。
 * 远程只允许 HTTPS，本机调试允许 HTTP；拒绝内嵌账号密码，避免把 API Key 发往被篡改的地址。
 */
export function normalizeDeepSeekBaseUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 300) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol === 'http:') {
      if (!LOCAL_HOSTS.has(url.hostname)) return null;
    } else if (url.protocol !== 'https:') {
      return null;
    }
    if (url.username || url.password) return null;
    const pathname = url.pathname.replace(/\/+$/, '');
    return `${url.origin}${pathname}`;
  } catch {
    return null;
  }
}

export async function fetchDeepSeekBalance(apiKey: string, baseUrl: string): Promise<BalanceSnapshot> {
  const key = apiKey.trim();
  if (!key) throw new Error('API Key 为空');
  const base = normalizeDeepSeekBaseUrl(baseUrl);
  if (!base) throw new Error('接口地址无效，仅支持 HTTPS 或本机地址');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`${base}/user/balance`, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(res.status === 401 ? 'API Key 无效' : `接口返回 ${res.status}`);
    }
    const data = (await res.json()) as RawBalance | null;
    if (!data || typeof data !== 'object') throw new Error('接口返回格式无效');
    const rawInfos = Array.isArray(data.balance_infos) ? data.balance_infos : [];
    const infos = rawInfos.map((item) => ({
      currency: typeof item?.currency === 'string' ? item.currency : 'CNY',
      total: typeof item?.total_balance === 'string' ? item.total_balance : '0',
      granted: typeof item?.granted_balance === 'string' ? item.granted_balance : '0',
      topped: typeof item?.topped_up_balance === 'string' ? item.topped_up_balance : '0',
    }));
    return { available: data.is_available !== false, infos, checkedAt: Date.now() };
  } finally {
    clearTimeout(timer);
  }
}

