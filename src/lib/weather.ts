/** 天气：Open-Meteo（免 API Key、免注册）+ BigDataCloud 逆地理，只走 HTTPS。 */

export type WeatherKind = 'clear' | 'cloud' | 'rain' | 'snow' | 'storm' | 'fog';

export interface DailyForecast {
  /** YYYY-MM-DD（当地日期） */
  date: string;
  code: number;
  kind: WeatherKind;
  label: string;
  max: number;
  min: number;
  /** 最大降水概率，0–100 */
  precipitation: number;
}

export interface WeatherSnapshot {
  temp: number;
  feels: number;
  humidity: number;
  wind: number;
  code: number;
  kind: WeatherKind;
  label: string;
  place: string;
  updatedAt: number;
  isDay: boolean;
  /** 未来 7 天，第 0 项是今天 */
  days: DailyForecast[];
}

const TIMEOUT = 9000;

async function jsonFetch<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  try {
    const res = await fetch(url, { signal: controller.signal, credentials: 'omit' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

const WEATHER_KINDS: readonly WeatherKind[] = ['clear', 'cloud', 'rain', 'snow', 'storm', 'fog'];
const isWeatherKind = (value: unknown): value is WeatherKind =>
  typeof value === 'string' && (WEATHER_KINDS as readonly string[]).includes(value);
const isFiniteNum = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const arr = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

export function kindOf(code: number): WeatherKind {
  if (!isFiniteNum(code)) return 'cloud';
  if (code === 0 || code === 1) return 'clear';
  if (code === 2 || code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 67) return 'rain';
  if (code >= 71 && code <= 77) return 'snow';
  if (code >= 80 && code <= 82) return 'rain';
  if (code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'cloud';
}

const LABELS: Array<[WeatherKind, string]> = [
  ['clear', '晴'],
  ['cloud', '多云'],
  ['rain', '有雨'],
  ['snow', '有雪'],
  ['storm', '雷雨'],
  ['fog', '有雾'],
];

export function labelOf(code: number): string {
  const kind = kindOf(code);
  return LABELS.find(([key]) => key === kind)?.[1] ?? '多云';
}

interface OpenMeteoResponse {
  current?: {
    temperature_2m?: number;
    apparent_temperature?: number;
    relative_humidity_2m?: number;
    wind_speed_10m?: number;
    weather_code?: number;
    is_day?: number;
  };
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: number[];
  };
}

const round = (value: unknown, fallback = 0) => (isFiniteNum(value) ? Math.round(value) : fallback);

function parseDays(daily: Partial<NonNullable<OpenMeteoResponse['daily']>> | null | undefined): DailyForecast[] {
  const source = daily && typeof daily === 'object' ? daily : {};
  const dates = arr<unknown>(source.time).filter((date): date is string => typeof date === 'string' && date.length >= 10);
  const codes = arr<unknown>(source.weather_code);
  const maxes = arr<unknown>(source.temperature_2m_max);
  const mins = arr<unknown>(source.temperature_2m_min);
  const precs = arr<unknown>(source.precipitation_probability_max);
  return dates.slice(0, 7).map((date, index) => {
    const rawCode = codes[index];
    const code = isFiniteNum(rawCode) ? rawCode : 2;
    return {
      date,
      code,
      kind: kindOf(code),
      label: labelOf(code),
      max: round(maxes[index]),
      min: round(mins[index]),
      precipitation: Math.min(100, Math.max(0, round(precs[index]))),
    };
  });
}

/** 校验缓存或接口数据，坏字段返回 null / 安全默认值，绝不让残缺数据进入渲染 */
export function parseWeatherSnapshot(value: unknown): WeatherSnapshot | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (
    !isFiniteNum(raw.temp) ||
    !isFiniteNum(raw.feels) ||
    !isFiniteNum(raw.humidity) ||
    !isFiniteNum(raw.wind) ||
    !isFiniteNum(raw.code) ||
    !isFiniteNum(raw.updatedAt)
  ) {
    return null;
  }
  if (!Array.isArray(raw.days)) return null;
  const days: DailyForecast[] = [];
  for (const entry of raw.days.slice(0, 7)) {
    if (!entry || typeof entry !== 'object') return null;
    const day = entry as Record<string, unknown>;
    if (typeof day.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day.date) || !isFiniteNum(day.max) || !isFiniteNum(day.min) || !isFiniteNum(day.precipitation)) {
      return null;
    }
    const code = isFiniteNum(day.code) ? day.code : 2;
    days.push({
      date: day.date,
      code,
      kind: isWeatherKind(day.kind) ? day.kind : kindOf(code),
      label: typeof day.label === 'string' && day.label ? day.label : labelOf(code),
      max: Math.round(day.max),
      min: Math.round(day.min),
      precipitation: Math.min(100, Math.max(0, Math.round(day.precipitation))),
    });
  }
  const code = raw.code;
  return {
    temp: Math.round(raw.temp),
    feels: Math.round(raw.feels),
    humidity: Math.round(raw.humidity),
    wind: Math.round(raw.wind),
    code,
    kind: isWeatherKind(raw.kind) ? raw.kind : kindOf(code),
    label: typeof raw.label === 'string' && raw.label ? raw.label : labelOf(code),
    place: typeof raw.place === 'string' ? raw.place : '',
    updatedAt: raw.updatedAt,
    isDay: typeof raw.isDay === 'boolean' ? raw.isDay : true,
    days,
  };
}

export async function fetchWeather(
  lat: number,
  lon: number,
  place: string,
): Promise<WeatherSnapshot> {
  if (!isFiniteNum(lat) || !isFiniteNum(lon)) throw new Error('无效的天气坐标');
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    '&forecast_days=7&timezone=auto';
  const data = (await jsonFetch<OpenMeteoResponse>(url)) ?? {};
  const current = data.current && typeof data.current === 'object' ? data.current : {};
  const code = isFiniteNum(current.weather_code) ? current.weather_code : 2;
  return {
    temp: round(current.temperature_2m),
    feels: round(isFiniteNum(current.apparent_temperature) ? current.apparent_temperature : current.temperature_2m),
    humidity: round(current.relative_humidity_2m),
    wind: round(current.wind_speed_10m),
    code,
    kind: kindOf(code),
    label: labelOf(code),
    place: typeof place === 'string' ? place : '',
    updatedAt: Date.now(),
    isDay: current.is_day === undefined ? true : current.is_day === 1 || (current.is_day as unknown) === true,
    days: parseDays(data.daily),
  };
}

/** 2026-12-14 → 今天 / 明天 / 周四 */
export function dayLabel(date: string, today = new Date()): string {
  const text = typeof date === 'string' ? date : '';
  if (!text) return '';
  const target = new Date(`${text}T00:00:00`);
  if (Number.isNaN(target.getTime())) return text;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.round((target.getTime() - start.getTime()) / 86_400_000);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === 2) return '后天';
  return `周${'日一二三四五六'[target.getDay()]}`;
}

interface ReverseGeo {
  city?: string;
  locality?: string;
  principalSubdivision?: string;
}

export async function reverseGeocode(lat: number, lon: number): Promise<string | null> {
  try {
    const url =
      'https://api.bigdatacloud.net/data/reverse-geocode-client' +
      `?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&localityLanguage=zh`;
    const data = (await jsonFetch<ReverseGeo>(url)) ?? {};
    return data.city || data.locality || data.principalSubdivision || null;
  } catch {
    return null;
  }
}

/** 城市名 → 坐标（用户拒绝定位时的兜底） */
interface GeoSearch {
  results?: Array<{ latitude: number; longitude: number; name: string; admin1?: string }>;
}

export async function geocodeCity(name: string): Promise<{ lat: number; lon: number; label: string } | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    trimmed,
  )}&count=1&language=zh&format=json`;
  const data = await jsonFetch<GeoSearch>(url);
  const results = Array.isArray(data?.results) ? data.results : [];
  const hit = results[0];
  if (!hit || !isFiniteNum(hit.latitude) || !isFiniteNum(hit.longitude)) return null;
  if (hit.latitude < -90 || hit.latitude > 90 || hit.longitude < -180 || hit.longitude > 180) return null;
  return {
    lat: hit.latitude,
    lon: hit.longitude,
    label: [hit.name, hit.admin1].filter(Boolean).join(' · '),
  };
}

/** 定位：8 秒超时，拒绝授权就抛错，由 UI 引导用户改用手动城市 */
export function locate(): Promise<{ lat: number; lon: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('当前环境不支持定位'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (error) => reject(error),
      { timeout: 8000, maximumAge: 15 * 60 * 1000, enableHighAccuracy: false },
    );
  });
}
