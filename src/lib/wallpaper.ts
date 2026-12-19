/**
 * 壁纸解析：把「资源库 + 主选 + 昼夜计划」收敛成一组可直接渲染的字段。
 * 参数与副作用分离，方便单测与迁移。
 */

export interface WallpaperAsset {
  id: string;
  name: string;
  /** 图片是缩略图本身；视频是首帧 poster */
  thumb: string;
  /** 平均亮度 0–1 */
  luminance: number;
  /** W4：主色与上下区域亮度（旧存档可缺省） */
  accent?: string;
  topLuminance?: number;
  bottomLuminance?: number;
}

export interface Schedule {
  enabled: boolean;
  /** 白天起始小时，0–23 */
  dayStart: number;
  /** 夜间起始小时，0–23 */
  nightStart: number;
  dayImageId: string | null;
  nightImageId: string | null;
  dayVideoId: string | null;
  nightVideoId: string | null;
}

export interface WallpaperState {
  mode: 'mesh' | 'image' | 'video';
  image: string | null;
  luminance: number;
  videoName: string | null;
  videoPoster: string | null;
  videoLuminance: number;
  imageId: string | null;
  videoId: string | null;
  images: WallpaperAsset[];
  videos: WallpaperAsset[];
  schedule: Schedule;
  accent?: string | null;
}

export type Phase = 'day' | 'night';

export const MAX_WALLPAPERS = 3;

/** 判断当前处于白天还是夜间；支持 dayStart > nightStart 的跨零点写法 */
export function phaseOf(date: Date, dayStart: number, nightStart: number): Phase {
  const hour = date.getHours() + date.getMinutes() / 60;
  const day = Math.min(23, Math.max(0, dayStart));
  const night = Math.min(23, Math.max(0, nightStart));
  if (day === night) return 'day';
  if (day < night) return hour >= day && hour < night ? 'day' : 'night';
  // 跨零点：白天从 day 一直延续到次日 night 之前
  return hour >= day || hour < night ? 'day' : 'night';
}

function pickId(primary: string | null, fallback: string | null, list: WallpaperAsset[]): string | null {
  if (primary && list.some((item) => item.id === primary)) return primary;
  if (fallback && list.some((item) => item.id === fallback)) return fallback;
  return list[0]?.id ?? null;
}

export interface ResolvedBackground {
  image: string | null;
  luminance: number;
  videoId: string | null;
  videoName: string | null;
  videoPoster: string | null;
  videoLuminance: number;
  accent: string | null;
  topLuminance: number;
  bottomLuminance: number;
  phase: Phase | null;
}

/** 只解析当前模式需要的字段；另一个模式的既有值原样保留 */
export function resolveBackground(state: WallpaperState, at: Date = new Date()): ResolvedBackground {
  const scheduled = state.schedule.enabled;
  const phase: Phase | null = scheduled
    ? phaseOf(at, state.schedule.dayStart, state.schedule.nightStart)
    : null;

  let image = state.image;
  let luminance = state.luminance;
  let videoName = state.videoName;
  let videoPoster = state.videoPoster;
  let videoLuminance = state.videoLuminance;
  let videoId = state.videoId;
  let accent: string | null = null;
  let topLuminance = state.luminance;
  let bottomLuminance = state.luminance;

  if (state.mode === 'image' && state.images.length > 0) {
    const wanted = scheduled
      ? pickId(
          phase === 'day' ? state.schedule.dayImageId : state.schedule.nightImageId,
          state.imageId,
          state.images,
        )
      : pickId(state.imageId, null, state.images);
    const asset = state.images.find((item) => item.id === wanted) ?? null;
    if (asset) {
      image = asset.thumb;
      luminance = asset.luminance;
      accent = asset.accent ?? state.accent ?? null;
      topLuminance = asset.topLuminance ?? luminance;
      bottomLuminance = asset.bottomLuminance ?? luminance;
    }
  }

  if (state.mode === 'video' && state.videos.length > 0) {
    const wanted = scheduled
      ? pickId(
          phase === 'day' ? state.schedule.dayVideoId : state.schedule.nightVideoId,
          state.videoId,
          state.videos,
        )
      : pickId(state.videoId, null, state.videos);
    const asset = state.videos.find((item) => item.id === wanted) ?? null;
    if (asset) {
      videoId = asset.id;
      videoName = asset.name;
      videoPoster = asset.thumb;
      videoLuminance = asset.luminance;
      accent = asset.accent ?? state.accent ?? null;
      topLuminance = asset.topLuminance ?? asset.luminance;
      bottomLuminance = asset.bottomLuminance ?? asset.luminance;
    }
  }

  return { image, luminance, videoId, videoName, videoPoster, videoLuminance, accent, topLuminance, bottomLuminance, phase };
}

/** 新增资源的稳定 id：v1 / i2 这类短串，同时决定 IndexedDB 键 */
export function nextAssetId(prefix: 'i' | 'v', list: WallpaperAsset[]): string {
  const used = new Set(list.map((item) => item.id));
  let index = 1;
  while (used.has(`${prefix}${index}`)) index += 1;
  return `${prefix}${index}`;
}