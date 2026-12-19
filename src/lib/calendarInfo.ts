/**
 * 日历悬浮详情：星期、农历、干支、节日。
 * 农历直接借浏览器的 Intl 中式历（不额外塞一份历法表），拿不到就只显示公历信息。
 */

import { getActiveLocale } from '../i18n';

const WEEK_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const FESTIVAL_EN: Record<string, string> = {
  元旦: "New Year's Day",
  情人节: "Valentine's Day",
  妇女节: "Women's Day",
  植树节: 'Arbor Day',
  愚人节: "April Fools' Day",
  劳动节: 'Labour Day',
  青年节: 'Youth Day',
  儿童节: "Children's Day",
  建党节: 'Party Founding Day',
  建军节: 'Army Day',
  教师节: "Teachers' Day",
  国庆节: 'National Day',
  双十一: 'Singles Day',
  国家公祭日: 'National Memorial Day',
  平安夜: 'Christmas Eve',
  圣诞节: 'Christmas',
  跨年夜: "New Year's Eve",
  春节: 'Spring Festival',
  元宵节: 'Lantern Festival',
  龙抬头: 'Dragon Head Raising Day',
  端午节: 'Dragon Boat Festival',
  七夕: 'Qixi Festival',
  中秋节: 'Mid-Autumn Festival',
  重阳节: 'Double Ninth Festival',
  腊八节: 'Laba Festival',
  小年: 'Minor New Year',
  除夕: "New Year's Eve",
};

/** 农历悬浮详情：英文下不展示中文农历，直接返回 null（由 describeDay 处理） */

export interface DayInfo {
  /** 12 月 14 日 */
  solar: string;
  weekday: string;
  /** 农历十一月六 → 冬月初六；浏览器不支持中式历时为 null */
  lunar: string | null;
  /** 丙午年 */
  ganzhi: string | null;
  /** 节日名；没有就是 null */
  festival: string | null;
  /** 今天 / 明天 / 还有 12 天 / 12 天前 */
  relative: string;
  /** 是否周末 */
  weekend: boolean;
}

const WEEK = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

const LUNAR_DAY = [
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
];

/** 公历节日：月份-日期 → 名称 */
const SOLAR_FESTIVALS: Record<string, string> = {
  '1-1': '元旦',
  '2-14': '情人节',
  '3-8': '妇女节',
  '3-12': '植树节',
  '4-1': '愚人节',
  '5-1': '劳动节',
  '5-4': '青年节',
  '6-1': '儿童节',
  '7-1': '建党节',
  '8-1': '建军节',
  '9-10': '教师节',
  '10-1': '国庆节',
  '11-11': '双十一',
  '12-13': '国家公祭日',
  '12-24': '平安夜',
  '12-25': '圣诞节',
  '12-31': '跨年夜',
};

const LUNAR_MONTH_INDEX: Record<string, number> = {
  正月: 1,
  一月: 1,
  二月: 2,
  三月: 3,
  四月: 4,
  五月: 5,
  六月: 6,
  七月: 7,
  八月: 8,
  九月: 9,
  十月: 10,
  十一月: 11,
  冬月: 11,
  十二月: 12,
  腊月: 12,
};

/** 农历节日：月-日 → 名称 */
const LUNAR_FESTIVALS: Record<string, string> = {
  '1-1': '春节',
  '1-15': '元宵节',
  '2-2': '龙抬头',
  '5-5': '端午节',
  '7-7': '七夕',
  '8-15': '中秋节',
  '9-9': '重阳节',
  '12-8': '腊八节',
  '12-23': '小年',
};

let lunarMonthDay: Intl.DateTimeFormat | null = null;
let lunarYear: Intl.DateTimeFormat | null = null;

function formatters() {
  if (lunarMonthDay) return { monthDay: lunarMonthDay, year: lunarYear };
  try {
    lunarMonthDay = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { month: 'long', day: 'numeric' });
    lunarYear = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { year: 'numeric' });
  } catch {
    lunarMonthDay = null;
    lunarYear = null;
  }
  return { monthDay: lunarMonthDay, year: lunarYear };
}

interface LunarParts {
  month: number;
  day: number;
  /** 直接用于展示的「十一月初六」 */
  label: string;
  leap: boolean;
}

function readLunar(date: Date): LunarParts | null {
  const { monthDay } = formatters();
  if (!monthDay) return null;
  try {
    const parts = monthDay.formatToParts(date);
    const monthText = parts.find((part) => part.type === 'month')?.value ?? '';
    const dayText = parts.find((part) => part.type === 'day')?.value ?? '';
    const leap = parts.some((part) => part.type === 'literal' && part.value.includes('闰')) || monthText.includes('闰');
    const monthName = monthText.replace('闰', '');
    const month = LUNAR_MONTH_INDEX[monthName] ?? 0;
    const day = Number(dayText.replace(/[^\d]/g, ''));
    if (!month || !Number.isFinite(day) || day <= 0) return null;
    return {
      month,
      day,
      leap,
      label: `${leap ? '闰' : ''}${monthName}${LUNAR_DAY[day - 1] ?? dayText}`,
    };
  } catch {
    return null;
  }
}

function readGanzhi(date: Date): string | null {
  const { year } = formatters();
  if (!year) return null;
  try {
    // 形如「2026丙午年」，只留干支
    const text = year.format(date);
    const match = text.match(/([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])/);
    return match ? `${match[1]}年` : null;
  } catch {
    return null;
  }
}

/** 两个日期相差几个自然日（忽略时分秒） */
function dayGap(from: Date, to: Date): number {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime();
  return Math.round((b - a) / 86_400_000);
}

/** 只判断节日，给日历格子点小圆点用；英文下返回英文名，无映射则留空 */
export function festivalOf(date: Date, locale = getActiveLocale()): string | null {
  const raw = festivalRaw(date);
  if (!raw) return null;
  return locale === 'en-US' ? FESTIVAL_EN[raw] ?? null : raw;
}

function festivalRaw(date: Date): string | null {
  const lunar = readLunar(date);
  const solarKey = `${date.getMonth() + 1}-${date.getDate()}`;
  const solar = SOLAR_FESTIVALS[solarKey] ?? null;
  if (solar) return solar;
  if (lunar && !lunar.leap) {
    const key = `${lunar.month}-${lunar.day}`;
    const hit = LUNAR_FESTIVALS[key] ?? null;
    if (hit) return hit;
  }
  if (lunar) {
    const tomorrow = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
    const next = readLunar(tomorrow);
    if (next && next.month === 1 && next.day === 1 && !next.leap) return '除夕';
  }
  return null;
}

export function describeDay(date: Date, today: Date = new Date()): DayInfo {
  const lunar = readLunar(date);
  const festival = festivalOf(date);

  const gap = dayGap(today, date);
  if (getActiveLocale() === 'en-US') {
    const enDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date);
    const enWeekday = WEEK_EN[date.getDay()];
    const enFestival = festival;
    const relative =
      gap === 0 ? 'Today' : gap === 1 ? 'Tomorrow' : gap === -1 ? 'Yesterday' : gap > 0 ? `In ${gap} days` : `${-gap} days ago`;
    return {
      solar: enDate,
      weekday: enWeekday,
      lunar: null,
      ganzhi: null,
      festival: enFestival,
      relative,
      weekend: date.getDay() === 0 || date.getDay() === 6,
    };
  }
  const relative =
    gap === 0 ? '今天' : gap === 1 ? '明天' : gap === -1 ? '昨天' : gap > 0 ? `还有 ${gap} 天` : `${-gap} 天前`;

  return {
    solar: `${date.getMonth() + 1} 月 ${date.getDate()} 日`,
    weekday: WEEK[date.getDay()],
    lunar: lunar?.label ?? null,
    ganzhi: readGanzhi(date),
    festival,
    relative,
    weekend: date.getDay() === 0 || date.getDay() === 6,
  };
}