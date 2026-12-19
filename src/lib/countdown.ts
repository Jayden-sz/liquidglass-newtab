/** 倒计时的展示格式化：48 小时内切到小时制，平时用天制 */
export interface CountdownDisplay {
  /** 大号数字，已经四舍五入到合适的单位 */
  value: string;
  unit: string;
  /** 补充说明：还剩多少分钟 / 大约多少周 / 已经过去多久 */
  detail: string;
  /** 48 小时内为 true，卡片会换成提醒色 */
  urgent: boolean;
  /** 已过期 */
  past: boolean;
  /** 0–1，从创建到目标之间的进度 */
  progress: number;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** 48 小时：超过这个距离就用天，之内用小时 */
export const URGENT_MS = 48 * HOUR;

export function describeCountdown(at: number, now: number, createdAt = at - DAY): CountdownDisplay {
  const diff = at - now;
  const span = Math.max(1, at - createdAt);
  const progress = Math.min(1, Math.max(0, (now - createdAt) / span));

  if (diff <= 0) {
    const late = -diff;
    return {
      value: '0',
      unit: '已到达',
      detail: late < HOUR ? '刚刚到点' : `已过去 ${Math.floor(late / HOUR)} 小时`,
      urgent: true,
      past: true,
      progress: 1,
    };
  }

  if (diff < URGENT_MS) {
    const hours = Math.floor(diff / HOUR);
    const minutes = Math.floor((diff % HOUR) / 60_000);
    if (hours < 1) {
      return {
        value: String(minutes),
        unit: '分钟',
        detail: `${Math.round(diff / 60_000)} 分钟后到点`,
        urgent: true,
        past: false,
        progress,
      };
    }
    return {
      value: String(hours),
      unit: '小时',
      detail: `还有 ${hours} 小时 ${String(minutes).padStart(2, '0')} 分`,
      urgent: true,
      past: false,
      progress,
    };
  }

  const days = Math.floor(diff / DAY);
  const weeks = Math.floor(days / 7);
  return {
    value: String(days),
    unit: '天',
    detail: weeks >= 2 ? `大约 ${weeks} 周` : `还有 ${days} 天 ${Math.floor((diff % DAY) / HOUR)} 小时`,
    urgent: false,
    past: false,
    progress,
  };
}

/** 目标时刻的短标签：12月20日 09:00 */
export function targetLabel(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}