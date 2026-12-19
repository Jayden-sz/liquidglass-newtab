/**
 * B 站卡片数据：只读公开接口，全部带 cookie 请求（未登录时热门仍可用，历史/收藏会返回 -101）。
 * 免 key、免 OAuth；失败信息透传给卡片做提示，不抛异常打断渲染。
 */

export type BilibiliView = 'popular' | 'later' | 'history' | 'fav';

export interface VideoCard {
  bvid: string;
  title: string;
  cover: string;
  author: string;
  /** 播放量，历史记录可能没有 */
  play: number | null;
  url: string;
}

export interface BilibiliResult {
  items: VideoCard[];
  /** 失败原因，空字符串表示成功 */
  error: string;
}

interface RawVideo {
  bvid?: string;
  title?: string;
  pic?: string;
  cover?: string;
  author?: string;
  author_name?: string;
  owner?: { name?: string };
  upper?: { name?: string };
  stat?: { view?: number };
  cnt_info?: { play?: number };
  history?: { bvid?: string };
}

interface RawResponse {
  code?: number;
  message?: string;
  data?: { list?: RawVideo[]; medias?: RawVideo[] };
}

const ENDPOINTS: Record<BilibiliView, (favId: string) => string> = {
  popular: () => 'https://api.bilibili.com/x/web-interface/popular?ps=8&pn=1',
  // 稍后再看：和收藏夹一样需要登录态
  later: () => 'https://api.bilibili.com/x/v2/history/toview?ps=8&pn=1',
  history: () => 'https://api.bilibili.com/x/web-interface/history/cursor?ps=8&type=archive',
  fav: (favId) =>
    favId
      ? `https://api.bilibili.com/x/v3/fav/resource/list?media_id=${encodeURIComponent(favId)}&ps=8&pn=1&platform=web`
      : '',
};

/** 接口返回的图片地址是 http:// 或 //，统一成 https，否则新标签页会被混合内容拦掉 */
function secureImage(raw: string | undefined): string {
  if (!raw) return '';
  if (raw.startsWith('//')) return `https:${raw}`;
  return raw.replace(/^http:\/\//i, 'https://');
}

function normalize(raw: RawVideo): VideoCard | null {
  const bvid = raw.bvid ?? raw.history?.bvid ?? '';
  const title = (raw.title ?? '').trim();
  if (!bvid || !title) return null;
  return {
    bvid,
    title,
    cover: secureImage(raw.pic ?? raw.cover),
    author: raw.owner?.name ?? raw.upper?.name ?? raw.author_name ?? raw.author ?? '',
    play: raw.stat?.view ?? raw.cnt_info?.play ?? null,
    url: `https://www.bilibili.com/video/${bvid}`,
  };
}

const FRIENDLY: Record<number, string> = {
  [-101]: '登录 B 站后才能看稍后再看、历史与收藏',
  [-400]: '请求参数不对，检查收藏夹 ID',
  [-403]: '没有权限访问这个收藏夹',
  [-404]: '收藏夹不存在',
};

import { formatCompactNumber } from './format';

export function formatCount(value: number | null): string {
  if (value == null) return '';
  return formatCompactNumber(value);
}

export interface FavFolder {
  id: string;
  title: string;
  count: number;
}

export interface BiliNav {
  mid: number;
  name: string;
  avatar: string;
}

let navCache: BiliNav | null = null;

/** 当前登录账号的 mid：收藏夹整夹跳转需要拼 space.bilibili.com/<mid>/favlist */
export async function fetchBiliNav(force = false): Promise<BiliNav | null> {
  if (navCache && !force) return navCache;
  try {
    const response = await fetch('https://api.bilibili.com/x/web-interface/nav', {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      data?: { isLogin?: boolean; mid?: number; uname?: string; face?: string };
    };
    if (!payload.data?.isLogin || !payload.data.mid) return null;
    navCache = {
      mid: payload.data.mid,
      name: payload.data.uname ?? '',
      avatar: secureImage(payload.data.face),
    };
    return navCache;
  } catch {
    return null;
  }
}

/** 收藏夹页面本身（不是夹子里的某个视频） */
export function favFolderUrl(mid: number | null, favId: string): string {
  const id = favId.trim();
  if (mid && id) return `https://space.bilibili.com/${mid}/favlist?fid=${encodeURIComponent(id)}&ftype=create`;
  // 没拿到 mid（未登录/接口失败）时退回 medialist，B 站会自行跳到对应收藏夹
  return id ? `https://www.bilibili.com/medialist/detail/ml${encodeURIComponent(id)}` : 'https://www.bilibili.com/';
}

/** 只有 favId、没有登录态时，从公开收藏夹信息里反查 UP 主 mid */
export async function fetchFavOwnerMid(favId: string): Promise<number | null> {
  const id = favId.trim();
  if (!id) return null;
  try {
    const response = await fetch(
      `https://api.bilibili.com/x/v3/fav/resource/list?media_id=${encodeURIComponent(id)}&ps=1&pn=1&platform=web`,
      { credentials: 'include', cache: 'no-store' },
    );
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      code?: number;
      data?: { info?: { upper?: { mid?: number } } };
    };
    const mid = payload.data?.info?.upper?.mid;
    return typeof mid === 'number' && mid > 0 ? mid : null;
  } catch {
    return null;
  }
}

/**
 * 读取当前登录账号的收藏夹列表（可视化选择用）。
 * 两个接口都需要登录 cookie；失败时把可读原因带回去，由设置页提示怎么手动取 ID。
 */
export async function fetchFavFolders(): Promise<{ folders: FavFolder[]; error: string; mid: number | null }> {
  try {
    const nav = await fetchBiliNav(true);
    if (!nav) return { folders: [], error: '请先在这个浏览器里登录 B 站', mid: null };
    const mid = nav.mid;

    const response = await fetch(
      `https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=${mid}&jsonp=jsonp`,
      { credentials: 'include', cache: 'no-store' },
    );
    if (!response.ok) return { folders: [], error: `收藏夹接口返回 ${response.status}`, mid };
    const payload = (await response.json()) as {
      code?: number;
      message?: string;
      data?: { list?: Array<{ id?: number; title?: string; media_count?: number }> };
    };
    if (payload.code !== 0) {
      return { folders: [], error: payload.message || `接口错误 ${payload.code}`, mid };
    }
    const folders = (payload.data?.list ?? [])
      .map((folder) => ({
        id: String(folder.id ?? ''),
        title: (folder.title ?? '').trim() || '未命名收藏夹',
        count: folder.media_count ?? 0,
      }))
      .filter((folder) => folder.id);
    return { folders, error: folders.length ? '' : '这个账号还没有自建收藏夹', mid };
  } catch {
    return { folders: [], error: '网络不通或接口拒绝了跨域请求', mid: null };
  }
}

export async function fetchBilibili(view: BilibiliView, favId: string): Promise<BilibiliResult> {
  const url = ENDPOINTS[view](favId.trim());
  if (!url) return { items: [], error: '在设置里填一个收藏夹 media_id' };
  try {
    const response = await fetch(url, { credentials: 'include', cache: 'no-store' });
    if (!response.ok) return { items: [], error: `接口返回 ${response.status}` };
    const payload = (await response.json()) as RawResponse;
    const code = payload.code ?? 0;
    if (code !== 0) {
      return { items: [], error: FRIENDLY[code] ?? payload.message ?? `接口错误 ${code}` };
    }
    const list = payload.data?.list ?? payload.data?.medias ?? [];
    const items = list.map((entry) => normalize(entry)).filter((entry): entry is VideoCard => entry !== null);
    return { items, error: items.length === 0 ? '这里暂时没有内容' : '' };
  } catch {
    return { items: [], error: '网络不通或接口拒绝了跨域请求' };
  }
}
