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

interface RawBalance {
  is_available?: boolean;
  balance_infos?: Array<{
    currency?: string;
    total_balance?: string;
    granted_balance?: string;
    topped_up_balance?: string;
  }>;
}

export async function fetchDeepSeekBalance(apiKey: string, baseUrl: string): Promise<BalanceSnapshot> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const base = baseUrl.replace(/\/+$/, '');
    const res = await fetch(`${base}/user/balance`, {
      headers: { Authorization: `Bearer ${apiKey.trim()}`, Accept: 'application/json' },
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(res.status === 401 ? 'API Key 无效' : `接口返回 ${res.status}`);
    }
    const data = (await res.json()) as RawBalance;
    const infos = (data.balance_infos ?? []).map((item) => ({
      currency: item.currency ?? 'CNY',
      total: item.total_balance ?? '0',
      granted: item.granted_balance ?? '0',
      topped: item.topped_up_balance ?? '0',
    }));
    return { available: data.is_available !== false, infos, checkedAt: Date.now() };
  } finally {
    clearTimeout(timer);
  }
}

