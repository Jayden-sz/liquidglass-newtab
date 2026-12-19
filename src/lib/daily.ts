/** 按日期取一条内容：同一天反复打开结果一致，手动换一条时叠加 shift。 */
export function dailyIndex(length: number, day: string, shift = 0): number {
  if (length <= 0) return 0;
  let hash = shift;
  for (let index = 0; index < day.length; index += 1) hash = (hash * 33 + day.charCodeAt(index)) % 100_003;
  return ((hash % length) + length) % length;
}

export function dayLabel(input: Date): string {
  return `${input.getMonth() + 1} 月 ${input.getDate()} 日`;
}