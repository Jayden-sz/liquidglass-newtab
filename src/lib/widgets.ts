/**
 * 卡片实例的 id 规则与缩放硬下限。
 * 单独成文件，避免 store ← registry ← widgets ← store 的循环引用。
 */

export const INSTANCE_SEP = '#';

/** `notes#2` → `notes`；普通 id 原样返回 */
export function widgetKind(id: string): string {
  const index = id.indexOf(INSTANCE_SEP);
  return index === -1 ? id : id.slice(0, index);
}

/** 是否为复制出来的第二张卡 */
export function isDuplicateWidget(id: string): boolean {
  return id.includes(INSTANCE_SEP);
}

/** 生成下一个可用实例 id（从 #2 开始，因为 #1 就是原卡） */
export function nextInstanceId(kind: string, existing: Record<string, unknown>): string {
  let index = 2;
  while (existing[`${kind}${INSTANCE_SEP}${index}`]) index += 1;
  return `${kind}${INSTANCE_SEP}${index}`;
}

/** 拖到多小都还能抓住的尺寸；再小就整体等比缩小内容 */
export const MIN_CARD_W = 128;
export const MIN_CARD_H = 80;
/** 内容最多缩到原尺寸的 34%，再小就没意义了 */
export const MIN_CONTENT_SCALE = 0.34;

/**
 * 卡片被拉到比默认尺寸更小时，内容整体等比缩小：
 * 极端比例（比如 900×84）下文字与图标不会被裁掉，只是变小。
 */
export function contentScale(width: number, height: number, baseW: number, baseH: number): number {
  if (!baseW || !baseH) return 1;
  return Math.max(MIN_CONTENT_SCALE, Math.min(1, width / baseW, height / baseH));
}