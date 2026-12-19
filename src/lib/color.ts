/** 文字配色：用户选色 + 背景对比度保护。 */

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

export function normalizeHex(input: string, fallback = '#16233F'): string {
  const value = input.trim();
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(value)) {
    const short = value.slice(1);
    return `#${short[0]}${short[0]}${short[1]}${short[1]}${short[2]}${short[2]}`.toUpperCase();
  }
  return fallback;
}

export function hexToRgb(input: string): [number, number, number] {
  const value = normalizeHex(input);
  return [
    parseInt(value.slice(1, 3), 16),
    parseInt(value.slice(3, 5), 16),
    parseInt(value.slice(5, 7), 16),
  ];
}

export function rgbTriplet(input: string): string {
  return hexToRgb(input).join(' ');
}

/** WCAG 相对亮度，只用于判断“这行字在背景上会不会消失” */
export function relativeLuminance(input: string): number {
  const channels = hexToRgb(input).map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function rgbToHsl(input: string): [number, number, number] {
  const [r, g, b] = hexToRgb(input).map((value) => value / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const delta = max - min;
  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / delta + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;
  return [h / 6, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hue2rgb = (p: number, q: number, t: number) => {
    let value = t;
    if (value < 0) value += 1;
    if (value > 1) value -= 1;
    if (value < 1 / 6) return p + (q - p) * 6 * value;
    if (value < 1 / 2) return q;
    if (value < 2 / 3) return p + (q - p) * (2 / 3 - value) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channels = [hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3)];
  return `#${channels
    .map((value) => Math.round(clamp(value) * 255).toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();
}

/**
 * 暗背景把字提亮、亮背景把字压暗，但保留原本色相。
 * 藏青在夜景里会变成同色相的浅蓝，而不是被洗成中性白；亮壁纸下仍是藏青。
 */
export function readableTextColor(input: string, backgroundLuminance: number, autoContrast = true): string {
  const chosen = normalizeHex(input);
  if (!autoContrast) return chosen;
  const bg = clamp(backgroundLuminance);
  const wantLight = bg <= 0.4;
  const target = wantLight ? 0.78 : 0.12;
  const current = relativeLuminance(chosen);
  if (wantLight ? current >= target : current <= target) return chosen;

  const [hue, saturation] = rgbToHsl(chosen);
  const sat = saturation < 0.06 ? 0 : Math.min(0.86, Math.max(0.34, saturation));
  let low = 0;
  let high = 1;
  for (let index = 0; index < 18; index += 1) {
    const mid = (low + high) / 2;
    const candidate = hslToHex(hue, sat, mid);
    const lum = relativeLuminance(candidate);
    if (wantLight ? lum >= target : lum <= target) high = mid;
    else low = mid;
  }
  return hslToHex(hue, sat, wantLight ? high : low);
}
