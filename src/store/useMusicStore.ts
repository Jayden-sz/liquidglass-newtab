import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { zustandStorage } from '../lib/storage';
import {
  clearMusicData,
  deleteTrackData,
  extractTrack,
  isMusicFile,
  saveTrackBlob,
} from '../lib/musicStore';

export type PlayerStyle = 'stage' | 'vinyl' | 'mini';
export type PlayMode = 'order' | 'shuffle' | 'reverse' | 'one';

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration: number;
  format: string;
  size: number;
  /** 160px 的封面小图，随 store 持久化 */
  cover?: string;
  /** 视频文件：封面上可以直接播 video */
  videoCover: boolean;
  addedAt: number;
}

interface MusicState {
  tracks: MusicTrack[];
  currentId: string | null;
  style: PlayerStyle;
  mode: PlayMode;
  volume: number;
  /** 运行时播放状态：不持久化，供动态壁纸静音和全局空格键读取 */
  playing: boolean;
}

interface MusicActions {
  addFiles: (files: FileList | File[]) => Promise<{ added: number; skipped: number; message: string }>;
  removeTrack: (id: string) => Promise<void>;
  clear: () => Promise<void>;
  setCurrent: (id: string | null) => void;
  setStyle: (style: PlayerStyle) => void;
  setMode: (mode: PlayMode) => void;
  setVolume: (volume: number) => void;
  setPlaying: (playing: boolean) => void;
  updateTrack: (id: string, patch: Partial<Omit<MusicTrack, 'id'>>) => void;
}

export const MUSIC_LIMIT = 60;
const MAX_FILE_BYTES = 350 * 1024 * 1024;
const MAX_TOTAL_BYTES = 1200 * 1024 * 1024;

const uid = (index: number) => `mt-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 5)}`;

export const useMusicStore = create<MusicState & MusicActions>()(
  persist(
    (set, get) => ({
      tracks: [],
      currentId: null,
      style: 'stage',
      mode: 'order',
      volume: 0.82,
      playing: false,

      addFiles: async (input) => {
        const files = Array.from(input).filter(isMusicFile);
        if (files.length === 0) {
          return { added: 0, skipped: 0, message: '没有可识别的音频或视频文件' };
        }
        const state = get();
        const room = Math.max(0, MUSIC_LIMIT - state.tracks.length);
        if (room === 0) {
          return { added: 0, skipped: files.length, message: `最多 ${MUSIC_LIMIT} 首，先删几首再添加` };
        }

        let used = state.tracks.reduce((sum, track) => sum + track.size, 0);
        const added: MusicTrack[] = [];
        let skipped = 0;
        let message = '';

        for (const file of files.slice(0, room)) {
          if (file.size > MAX_FILE_BYTES) {
            skipped += 1;
            message = '有文件超过 350MB，已跳过';
            continue;
          }
          if (used + file.size > MAX_TOTAL_BYTES) {
            skipped += 1;
            message = '本地音乐库到 1.2GB 上限了，删掉一些再加';
            continue;
          }
          try {
            const meta = await extractTrack(file);
            const id = uid(added.length);
            // 视频曲目本身就能当封面，不再往 COVERS 里重复存一份，省一半空间
            await saveTrackBlob(id, file);
            used += file.size;
            const track: MusicTrack = {
              id,
              title: meta.title,
              artist: meta.artist,
              album: meta.album,
              duration: meta.duration,
              format: meta.format,
              size: file.size,
              cover: meta.cover,
              videoCover: meta.videoCover,
              addedAt: Date.now(),
            };
            added.push(track);
            // 逐个入库：一张专辑几十首时，不用等最后一首解析完才看见列表
            set((current) => ({
              tracks: [...current.tracks, track],
              currentId: current.currentId ?? track.id,
            }));
          } catch {
            skipped += 1;
            message = '有文件读取失败，已跳过';
          }
        }

        const extra = files.length > room ? `，超出上限 ${files.length - room} 个` : '';
        return {
          added: added.length,
          skipped,
          message: message || (added.length ? `已加入 ${added.length} 首${extra}` : '没有成功加入的文件'),
        };
      },

      removeTrack: async (id) => {
        await deleteTrackData(id).catch(() => undefined);
        set((current) => {
          const tracks = current.tracks.filter((track) => track.id !== id);
          const currentRemoved = current.currentId === id;
          return {
            tracks,
            currentId: currentRemoved ? (tracks[0]?.id ?? null) : current.currentId,
            playing: tracks.length === 0 ? false : current.playing,
          };
        });
      },

      clear: async () => {
        await clearMusicData().catch(() => undefined);
        set({ tracks: [], currentId: null, playing: false });
      },

      setCurrent: (id) => set({ currentId: id }),
      setStyle: (style) => set({ style }),
      setMode: (mode) => set({ mode }),
      setVolume: (volume) => set({ volume: Math.min(1, Math.max(0, volume)) }),
      setPlaying: (playing) => set({ playing: Boolean(playing) }),
      updateTrack: (id, patch) =>
        set((current) => ({
          tracks: current.tracks.map((track) => (track.id === id ? { ...track, ...patch } : track)),
        })),
    }),
    {
      name: 'lg.music.v1',
      version: 1,
      storage: createJSONStorage(() => zustandStorage),
      migrate: (persisted) => {
        const raw = (persisted ?? {}) as Partial<MusicState>;
        const styles: PlayerStyle[] = ['stage', 'vinyl', 'mini'];
        const modes: PlayMode[] = ['order', 'shuffle', 'reverse', 'one'];
        const tracks = Array.isArray(raw.tracks)
          ? raw.tracks
              .filter((track): track is MusicTrack => !!track && typeof track.id === 'string' && typeof track.title === 'string')
              .slice(0, MUSIC_LIMIT)
          : [];
        return {
          tracks,
          currentId: tracks.some((track) => track.id === raw.currentId) ? (raw.currentId ?? null) : (tracks[0]?.id ?? null),
          style: styles.includes(raw.style as PlayerStyle) ? (raw.style as PlayerStyle) : 'stage',
          mode: modes.includes(raw.mode as PlayMode) ? (raw.mode as PlayMode) : 'order',
          volume: Number.isFinite(raw.volume) ? Math.min(1, Math.max(0, Number(raw.volume))) : 0.82,
          playing: false,
        } as MusicState;
      },
      partialize: (state) => ({
        tracks: state.tracks,
        currentId: state.currentId,
        style: state.style,
        mode: state.mode,
        volume: state.volume,
      }),
    },
  ),
);