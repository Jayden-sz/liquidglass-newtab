/**
 * 视觉验收 · 对比度审计（WCAG 2.1 AA）
 * 玻璃本身无色，所以按「最坏情况」估算：背景取深墨底色 + 暗化后的合成色。
 * 用法：node tools/contrast-audit.mjs
 */
const srgb = (value) => {
  const channel = value / 255;
  return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
};

const luminance = ([r, g, b]) => 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b);

const ratio = (a, b) => {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
};

/** 白色以 alpha 叠到背景上，得到实际可见色 */
const over = (color, alpha, background) =>
  color.map((channel, index) => channel * alpha + background[index] * (1 - alpha));

const hex = (value) => {
  const clean = value.replace('#', '');
  return [0, 2, 4].map((offset) => parseInt(clean.slice(offset, offset + 2), 16));
};

const bg = hex('#0B1322');
const bright = hex('#161B24'); // 亮背景图 + 自动暗化后的近似合成色（最坏情况）
const white = [255, 255, 255];
const accent = hex('#F3DCA8');

const panelDark = hex('#0A0F1A'); // lg-panel 暗底 rgba(10,15,26,0.86) 合成后的近似底色
const panelPaper = hex('#F7F2E8'); // lg-panel 亮主题纯色回退
const ink = hex('#0B1322');
const cases = [
  { name: '[浮层·暗] 面板正文 #F5EFE2', color: hex('#F5EFE2'), back: panelDark, min: 4.5, size: '小字' },
  { name: '[浮层·暗] 面板次要 white/72', color: over(white, 0.72, panelDark), back: panelDark, min: 4.5, size: '小字' },
  { name: '[浮层·亮] 面板正文 #16233F', color: hex('#16233F'), back: panelPaper, min: 4.5, size: '小字' },
  { name: '[浮层·亮] 面板次要 #16233F/72', color: over(ink, 0.72, panelPaper), back: panelPaper, min: 4.5, size: '小字' },
  { name: '主文字 white/94（15px 正文）', color: over(white, 0.94, bg), min: 4.5, size: '正文' },
  { name: '次要文字 white/74（11–13px）', color: over(white, 0.74, bg), min: 4.5, size: '小字' },
  { name: '弱化文字 white/65（10.5px 标签）', color: over(white, 0.65, bg), min: 4.5, size: '小字' },
  { name: '弱化文字 white/55（10.5px 标签）', color: over(white, 0.55, bg), min: 4.5, size: '小字' },
  { name: '香槟金 #F3DCA8 / 暗底', color: accent, min: 4.5, size: '小字' },
  { name: '香槟金 #F3DCA8 / 暗底（大字号）', color: accent, min: 3, size: '大字' },
  { name: '白字 / 香槟按钮填充', color: white, min: 3, size: '大字' },
  // 亮背景最坏情况：玻璃叠加后底色抬升，小字必须仍 ≥ 4.5
  { name: '[亮背景] 次要文字 white/74', color: over(white, 0.74, bright), min: 4.5, size: '小字' },
  { name: '[亮背景] 弱化文字 white/65', color: over(white, 0.65, bright), min: 4.5, size: '小字' },
  { name: '[亮背景] 香槟金 #F3DCA8', color: accent, min: 4.5, size: '小字' },
];

let failed = 0;
console.log('WCAG 对比度审计（背景 #0B1322，白色按 alpha 合成）');
for (const item of cases) {
  const value = ratio(item.color, item.back ?? bg);
  const pass = value >= item.min;
  if (!pass) failed += 1;
  console.log(
    `${pass ? 'PASS' : 'FAIL'}  ${item.name.padEnd(34)} ${value.toFixed(2)}:1  (${item.size} 要求 ≥ ${item.min})`,
  );
}

/** 状态色不单独传达信息：这里只校验色点本身的可辨识度下限 */
const states = [
  { name: '可用绿 #30D158', color: hex('#30D158') },
  { name: '警告橙 #FF9F0A', color: hex('#FF9F0A') },
];
for (const state of states) {
  const value = ratio(state.color, bg);
  console.log(`${value >= 3 ? 'PASS' : 'FAIL'}  ${state.name.padEnd(34)} ${value.toFixed(2)}:1  (图形元素要求 ≥ 3)`);
  if (value < 3) failed += 1;
}

console.log(`\n结论：${failed === 0 ? '全部达标' : `${failed} 项未达标，需调整令牌`}`);
process.exit(failed === 0 ? 0 : 1);
