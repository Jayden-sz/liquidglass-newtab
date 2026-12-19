/** 一点天文计算：月相与日出日落，全部本地算，不请求网络。 */

const SYNODIC = 29.530588853;
/** 2000-01-06 18:14 UTC 的朔月 */
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
const DAY = 86_400_000;

export interface MoonInfo {
  /** 0–1，0 为朔，0.5 为望 */
  phase: number;
  /** 月龄，天 */
  age: number;
  /** 被照亮的比例 0–1 */
  illumination: number;
  name: string;
  /** 距下一次满月还有几天 */
  toFull: number;
}

export function moonAt(at: number): MoonInfo {
  const cycles = (at - NEW_MOON) / DAY / SYNODIC;
  const phase = ((cycles % 1) + 1) % 1;
  const age = phase * SYNODIC;
  const illumination = (1 - Math.cos(phase * Math.PI * 2)) / 2;
  const name =
    age < 1.85
      ? '新月'
      : age < 5.54
        ? '蛾眉月'
        : age < 9.23
          ? '上弦月'
          : age < 12.91
            ? '盈凸月'
            : age < 16.61
              ? '满月'
              : age < 20.3
                ? '亏凸月'
                : age < 23.99
                  ? '下弦月'
                  : age < 27.68
                    ? '残月'
                    : '新月';
  const toFull = ((0.5 - phase + 1) % 1) * SYNODIC;
  return { phase, age, illumination, name, toFull };
}

const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export interface SunInfo {
  /** 当地时间的分钟数（0–1440），极昼 / 极夜为 null */
  sunrise: number | null;
  sunset: number | null;
  /** 白天长度（分钟） */
  daylight: number;
  /** 当前太阳在白天里的进度 0–1 */
  progress: number;
  polar: 'day' | 'night' | null;
}

/**
 * NOAA 简化算法。lat 北纬为正，lon 东经为正，tz 是当地时区偏移（小时，东八区为 8）。
 */
export function sunAt(at: Date, lat: number, lon: number, tz = -at.getTimezoneOffset() / 60): SunInfo {
  const start = new Date(at.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((at.getTime() - start.getTime()) / DAY);
  const hour = at.getHours() + at.getMinutes() / 60;
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (hour - 12) / 24);

  const eqtime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const cosHa =
    Math.cos(toRad(90.833)) / (Math.cos(toRad(lat)) * Math.cos(decl)) - Math.tan(toRad(lat)) * Math.tan(decl);
  const noon = 720 - 4 * lon - eqtime + tz * 60;

  if (cosHa > 1) {
    return { sunrise: null, sunset: null, daylight: 0, progress: 0, polar: 'night' };
  }
  if (cosHa < -1) {
    return { sunrise: null, sunset: null, daylight: 1440, progress: clamp((hour * 60) / 1440, 0, 1), polar: 'day' };
  }
  const ha = toDeg(Math.acos(cosHa));
  const sunrise = noon - ha * 4;
  const sunset = noon + ha * 4;
  const nowMin = hour * 60;
  return {
    sunrise,
    sunset,
    daylight: sunset - sunrise,
    progress: clamp((nowMin - sunrise) / Math.max(1, sunset - sunrise), 0, 1),
    polar: null,
  };
}

export const clockLabel = (minutes: number | null): string => {
  if (minutes === null) return '--:--';
  const wrapped = ((minutes % 1440) + 1440) % 1440;
  const hour = Math.floor(wrapped / 60);
  const minute = Math.round(wrapped % 60);
  return `${String(hour).padStart(2, '0')}:${String(minute === 60 ? 0 : minute).padStart(2, '0')}`;
};

export const durationLabel = (minutes: number): string =>
  `${Math.floor(minutes / 60)} 小时 ${String(Math.round(minutes % 60)).padStart(2, '0')} 分`;