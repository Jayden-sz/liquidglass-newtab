/**
 * 中国法定节假日与调休（2026–2027，来源：国务院办公厅放假通知）。
 * 只做“今天要不要上班/上学”的判断：
 *   - 调休上班日（周末补班）优先算工作日
 *   - 法定放假日一律不算工作日
 *   - 其余按周一至周五
 * 2028 年及以后的通知还没发布，退回普通周末规则，不会把日期算错到离谱。
 */

import { getActiveLocale } from '../i18n';

const range = (start: string, end: string): string[] => {
  const out: string[] = [];
  const cursor = new Date(`${start}T00:00:00`);
  const last = new Date(`${end}T00:00:00`);
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(last.getTime())) return out;
  while (cursor <= last) {
    out.push(dayKeyOf(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
};

const dayKeyOf = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** 法定放假（含与周末连休、调休出来的假期） */
const HOLIDAY_RANGES: Record<number, Array<[string, string]>> = {
  2026: [
    ['2026-01-01', '2026-01-03'], // 元旦
    ['2026-02-15', '2026-02-23'], // 春节
    ['2026-04-04', '2026-04-06'], // 清明
    ['2026-05-01', '2026-05-05'], // 劳动节
    ['2026-06-19', '2026-06-21'], // 端午
    ['2026-09-25', '2026-09-27'], // 中秋
    ['2026-10-01', '2026-10-07'], // 国庆
  ],
  2027: [
    ['2027-01-01', '2027-01-03'], // 元旦
    ['2027-02-05', '2027-02-13'], // 春节
    ['2027-04-03', '2027-04-05'], // 清明
    ['2027-05-01', '2027-05-05'], // 劳动节
    ['2027-06-09', '2027-06-09'], // 端午
    ['2027-09-15', '2027-09-15'], // 中秋
    ['2027-10-01', '2027-10-07'], // 国庆
  ],
};

/** 调休上班的周末 */
const MAKEUP_DAYS = new Set<string>([
  // 2026
  '2026-01-04',
  '2026-02-14',
  '2026-02-28',
  '2026-05-09',
  '2026-09-20',
  '2026-10-10',
  // 2027
  '2027-01-31',
  '2027-02-14',
  '2027-05-08',
  '2027-09-26',
  '2027-10-09',
]);

const HOLIDAYS = new Set<string>(
  Object.values(HOLIDAY_RANGES).flatMap((ranges) => ranges.flatMap(([start, end]) => range(start, end))),
);

const SUPPORTED_YEARS = new Set(Object.keys(HOLIDAY_RANGES).map(Number));

export interface WorkdayInfo {
  /** 今天是否需要上班/上学 */
  workday: boolean;
  /** 法定假日、调休补班、普通周末；用于日历和设置页的解释文案 */
  kind: 'workday' | 'holiday' | 'makeup' | 'weekend';
  label: string;
  /** 该年份是否已收录国务院安排；false 时只有普通周末规则 */
  known: boolean;
}

export function workdayInfo(date: Date): WorkdayInfo {
  const key = dayKeyOf(date);
  const known = SUPPORTED_YEARS.has(date.getFullYear());
  const en = getActiveLocale() === 'en-US';
  if (MAKEUP_DAYS.has(key)) {
    return { workday: true, kind: 'makeup', label: en ? 'Make-up workday' : '调休上班', known };
  }
  if (HOLIDAYS.has(key)) {
    return { workday: false, kind: 'holiday', label: en ? 'Public holiday' : '法定假日', known };
  }
  const weekday = date.getDay();
  if (weekday === 0 || weekday === 6) {
    return { workday: false, kind: 'weekend', label: en ? 'Weekend' : '周末', known };
  }
  return { workday: true, kind: 'workday', label: en ? 'Workday' : '工作日', known };
}

export function isCnWorkday(date: Date): boolean {
  return workdayInfo(date).workday;
}

/** 设置页用：把某年的调休安排说清楚，避免用户以为是普通“周一到周五” */
export function holidayCoverageLabel(): string {
  return getActiveLocale() === 'en-US'
    ? 'Includes China public holidays and make-up workdays for 2026–2027'
    : '已内置 2026–2027 年国务院法定节假日与调休安排';
}