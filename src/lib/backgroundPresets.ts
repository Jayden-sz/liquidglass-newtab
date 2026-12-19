/** W5 M4：6 套纯本地程序化预设背景（CSS 渐变与光斑，0 外部请求、不新增资产） */
export interface BackgroundPreset {
  id: string;
  name: { 'zh-CN': string; 'en-US': string };
  base: string;
  wells: [string, string, string, string];
  accent: string;
  luminance: number;
}

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  {
    id: 'gilded-night',
    name: { 'zh-CN': '鎏金夜幕', 'en-US': 'Gilded Night' },
    base: 'linear-gradient(168deg,#1a1630 0%,#191326 42%,#100d1c 76%,#08060f 100%)',
    wells: [
      'radial-gradient(circle, rgba(228,184,99,0.28) 0%, rgba(228,184,99,0.08) 40%, transparent 72%)',
      'radial-gradient(circle, rgba(110,72,160,0.45) 0%, rgba(110,72,160,0.14) 42%, transparent 74%)',
      'radial-gradient(circle, rgba(150,88,48,0.34) 0%, rgba(150,88,48,0.1) 44%, transparent 74%)',
      'radial-gradient(circle, rgba(243,220,168,0.18) 0%, transparent 70%)',
    ],
    accent: '#E4B863',
    luminance: 0.18,
  },
  {
    id: 'deep-glow',
    name: { 'zh-CN': '深海微光', 'en-US': 'Deep Sea Glow' },
    base: 'linear-gradient(168deg,#071a2b 0%,#082234 44%,#061521 78%,#030a12 100%)',
    wells: [
      'radial-gradient(circle, rgba(72,190,210,0.3) 0%, rgba(72,190,210,0.08) 40%, transparent 72%)',
      'radial-gradient(circle, rgba(30,100,160,0.45) 0%, rgba(30,100,160,0.14) 42%, transparent 74%)',
      'radial-gradient(circle, rgba(24,150,130,0.32) 0%, rgba(24,150,130,0.1) 44%, transparent 74%)',
      'radial-gradient(circle, rgba(170,235,240,0.16) 0%, transparent 70%)',
    ],
    accent: '#5BC0BE',
    luminance: 0.2,
  },
  {
    id: 'misty-violet',
    name: { 'zh-CN': '晨雾紫霞', 'en-US': 'Misty Violet' },
    base: 'linear-gradient(168deg,#241a36 0%,#2c1c40 40%,#3b2447 72%,#160f22 100%)',
    wells: [
      'radial-gradient(circle, rgba(240,183,166,0.28) 0%, rgba(240,183,166,0.08) 42%, transparent 74%)',
      'radial-gradient(circle, rgba(140,88,180,0.42) 0%, rgba(140,88,180,0.13) 44%, transparent 74%)',
      'radial-gradient(circle, rgba(220,130,160,0.26) 0%, transparent 72%)',
      'radial-gradient(circle, rgba(255,225,200,0.16) 0%, transparent 68%)',
    ],
    accent: '#E8A9C0',
    luminance: 0.24,
  },
  {
    id: 'pine-slate',
    name: { 'zh-CN': '松石墨绿', 'en-US': 'Pine Slate' },
    base: 'linear-gradient(168deg,#10221d 0%,#163028 44%,#0d1c17 78%,#060d0a 100%)',
    wells: [
      'radial-gradient(circle, rgba(163,184,153,0.26) 0%, rgba(163,184,153,0.08) 42%, transparent 74%)',
      'radial-gradient(circle, rgba(52,110,86,0.42) 0%, rgba(52,110,86,0.13) 44%, transparent 74%)',
      'radial-gradient(circle, rgba(190,160,90,0.2) 0%, transparent 70%)',
      'radial-gradient(circle, rgba(120,170,140,0.18) 0%, transparent 68%)',
    ],
    accent: '#A3B899',
    luminance: 0.2,
  },
  {
    id: 'aurora-veil',
    name: { 'zh-CN': '极光薄幕', 'en-US': 'Aurora Veil' },
    base: 'linear-gradient(168deg,#081b24 0%,#0c2634 42%,#102b2c 72%,#071016 100%)',
    wells: [
      'radial-gradient(circle, rgba(110,231,183,0.28) 0%, rgba(110,231,183,0.08) 40%, transparent 72%)',
      'radial-gradient(circle, rgba(56,189,248,0.32) 0%, rgba(56,189,248,0.1) 42%, transparent 74%)',
      'radial-gradient(circle, rgba(139,92,246,0.28) 0%, rgba(139,92,246,0.09) 44%, transparent 74%)',
      'radial-gradient(circle, rgba(190,242,230,0.16) 0%, transparent 68%)',
    ],
    accent: '#6EE7B7',
    luminance: 0.19,
  },
  {
    id: 'ember-sunset',
    name: { 'zh-CN': '暖阳余晖', 'en-US': 'Ember Sunset' },
    base: 'linear-gradient(168deg,#2a1620 0%,#331a24 42%,#241420 74%,#120a10 100%)',
    wells: [
      'radial-gradient(circle, rgba(251,146,60,0.3) 0%, rgba(251,146,60,0.09) 40%, transparent 72%)',
      'radial-gradient(circle, rgba(244,114,182,0.28) 0%, rgba(244,114,182,0.09) 42%, transparent 74%)',
      'radial-gradient(circle, rgba(180,83,9,0.32) 0%, rgba(180,83,9,0.1) 44%, transparent 74%)',
      'radial-gradient(circle, rgba(253,230,138,0.15) 0%, transparent 68%)',
    ],
    accent: '#FB923C',
    luminance: 0.22,
  },
];

export const presetById = (id: string | null | undefined): BackgroundPreset | null =>
  BACKGROUND_PRESETS.find((item) => item.id === id) ?? null;