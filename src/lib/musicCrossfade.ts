/**
 * 音乐卡片的跨曲过渡与切歌规则。
 * 纯函数集中在这里，播放组件只负责把计算结果落到音频节点与界面上。
 */

export const CROSSFADE_MAX_SEC = 6;
export const CROSSFADE_MIN_SEC = 0.8;

/** 跨曲过渡时长：长曲最多 6 秒，短曲按比例缩短，避免刚响起就淡出 */
export function crossfadeDurationSec(trackDuration: number): number {
  if (!Number.isFinite(trackDuration) || trackDuration <= 0) return CROSSFADE_MAX_SEC;
  return Math.min(CROSSFADE_MAX_SEC, Math.max(CROSSFADE_MIN_SEC, trackDuration * 0.3));
}

/** 自动跨曲提前量：在曲目结束前多久开始把下一首淡入 */
export function autoCrossfadeLeadSec(trackDuration: number): number {
  if (!Number.isFinite(trackDuration) || trackDuration <= 0) return 0;
  return Math.min(CROSSFADE_MAX_SEC, Math.max(1.2, trackDuration * 0.12));
}

/** 是否应该提前触发自动跨曲；单曲循环、短音频和曲库只有一首时不触发 */
export function shouldAutoCrossfade(
  duration: number,
  currentTime: number,
  mode: 'order' | 'shuffle' | 'reverse' | 'one',
  trackCount: number,
): boolean {
  if (trackCount < 2 || mode === 'one') return false;
  if (!Number.isFinite(duration) || !Number.isFinite(currentTime)) return false;
  if (duration < 6 || currentTime <= 0) return false;
  const remaining = duration - currentTime;
  return remaining > 0.2 && remaining <= autoCrossfadeLeadSec(duration);
}

/** 等功率交叉淡化曲线：两路功率和恒定，中间不会出现明显音量塌陷 */
export function equalPowerGains(progress: number): { out: number; in: number } {
  const p = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  return {
    out: Math.cos((p * Math.PI) / 2),
    in: Math.sin((p * Math.PI) / 2),
  };
}

/** 按播放模式计算下一首 id；随机模式保证不原地重复 */
export function nextTrackId(
  tracks: ReadonlyArray<{ id: string }>,
  currentId: string | null,
  mode: 'order' | 'shuffle' | 'reverse' | 'one',
  direction: 1 | -1,
  random: () => number = Math.random,
): string | null {
  if (tracks.length === 0) return null;
  const currentIndex = tracks.findIndex((track) => track.id === currentId);
  const safeIndex = currentIndex < 0 ? 0 : currentIndex;
  if (tracks.length === 1) return tracks[0].id;
  if (mode === 'shuffle') {
    const pick = Math.min(tracks.length - 2, Math.max(0, Math.floor(random() * (tracks.length - 1))));
    return tracks[pick >= safeIndex ? pick + 1 : pick].id;
  }
  const delta = mode === 'reverse' ? -direction : direction;
  return tracks[(safeIndex + delta + tracks.length) % tracks.length].id;
}
