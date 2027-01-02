import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useMusicStore } from '../store/useMusicStore';
import { glassForLuminance } from '../lib/image';
import { getBackgroundVideo } from '../lib/videoStore';
import { paintCover, setBackdropSource } from '../lib/backdrop';
import { presetById } from '../lib/backgroundPresets';

/**
 * 背景场景：玻璃需要「有东西可折射」。
 * 默认是深墨夜景 + 四团缓慢漂移的光源（蓝为主、香槟金只做一点暖）；
 * 用户换图后光源退场，只剩暗化 + 颗粒，避免和照片打架；
 * 视频模式播放 IndexedDB 里的本地 Blob，首帧 poster 在解码前顶上。
 */
export function Background() {
  const bg = useAppStore((state) => state.bg);
  /** W5-0 P0-2：大尺寸径向光斑（1920×1080 首次栅格化较重）延后到首帧之后挂载，拆开首屏长任务 */
  const [wellsReady, setWellsReady] = useState(false);
  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => setWellsReady(true));
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, []);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // 性能模式：先只加载静态启动图，延迟结束后再读取并播放视频
  const [deferElapsed, setDeferElapsed] = useState(false);
  const deferActive = bg.mode === 'video' && bg.videoDeferred;
  const waitingDeferred = deferActive && !deferElapsed;
  const startupImage = bg.videoDeferredImage || bg.videoPoster;
  const startupImageRef = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    if (bg.mode !== 'video' || !bg.videoDeferred) {
      setDeferElapsed(true);
      return;
    }
    setDeferElapsed(false);
    const seconds = Math.min(60, Math.max(1, Number(bg.videoDeferredDelay) || 10));
    const timer = window.setTimeout(() => setDeferElapsed(true), seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [bg.mode, bg.videoDeferred, bg.videoDeferredDelay, bg.videoId]);
  // 自动播放有声视频常被浏览器拦下：拦了就退回静音，并提示一次
  const [mutedByPolicy, setMutedByPolicy] = useState(false);
  // 首页被切到后台 / 别的标签页时，视频壁纸只静音，不暂停，回来仍是同一帧
  const [pageHidden, setPageHidden] = useState(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
  );
  const pushToast = useAppStore((state) => state.pushToast);
  const musicPlaying = useMusicStore((state) => state.playing);
  const silencedByMusic = bg.muteWallpaperOnMusic && musicPlaying;
  const videoAudible = bg.videoSound && !silencedByMusic;
  const isImage = bg.mode === 'image' && bg.image;
  const isVideo = bg.mode === 'video';
  const preset = !isImage && !isVideo ? presetById(bg.preset) : null;
  const luminance = isVideo ? bg.videoLuminance : bg.luminance;
  const auto = (isImage || isVideo) && bg.autoAdapt ? glassForLuminance(luminance) : null;
  const dim = auto ? Math.max(bg.dim, auto.scrim) : bg.dim;

  useEffect(() => {
    if (!isVideo || waitingDeferred) {
      setVideoUrl(null);
      return;
    }
    let revoked = false;
    let objectUrl: string | null = null;
    void getBackgroundVideo(bg.videoId ?? 'v1').then((blob) => {
      if (revoked || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setVideoUrl(objectUrl);
    });
    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setVideoUrl(null);
    };
  }, [isVideo, waitingDeferred, bg.videoId, bg.videoName, bg.videoPoster]);

  /** 声音开关：静音时直接 muted；开声音但被策略拒绝时退回静音并提示一次 */
  useEffect(() => {
    const node = videoRef.current;
    if (!node) return;
    node.muted = pageHidden || !videoAudible || mutedByPolicy;
    if (pageHidden || !videoAudible) return;
    void node.play().catch(() => {
      node.muted = true;
      setMutedByPolicy(true);
      pushToast({
        title: '浏览器拦截了有声自动播放',
        detail: '已临时静音；点一下页面任意位置即可恢复声音',
        tone: 'info',
      });
    });
  }, [videoAudible, bg.videoSound, bg.muteWallpaperOnMusic, silencedByMusic, bg.videoId, mutedByPolicy, pageHidden, pushToast, videoUrl]);

  useEffect(() => {
    const syncVisibility = () => setPageHidden(document.visibilityState === 'hidden');
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => document.removeEventListener('visibilitychange', syncVisibility);
  }, []);

  useEffect(() => {
    if (!mutedByPolicy) return;
    const restore = () => setMutedByPolicy(false);
    document.addEventListener('pointerdown', restore, { once: true });
    return () => document.removeEventListener('pointerdown', restore);
  }, [mutedByPolicy]);

  /** 卡片逐卡取字色时要用背景帧：图片/视频各给一个画法，纯渐变交给全局字体色 */
  const imageRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!isImage || !bg.image) {
      imageRef.current = null;
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    img.src = bg.image;
    imageRef.current = img;
    return () => {
      imageRef.current = null;
    };
  }, [isImage, bg.image]);

  useEffect(() => {
    if (!isVideo || !startupImage) {
      startupImageRef.current = null;
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    img.src = startupImage;
    startupImageRef.current = img;
    return () => {
      startupImageRef.current = null;
    };
  }, [isVideo, startupImage]);

  useEffect(() => {
    if (isImage) {
      setBackdropSource({
        paint: (ctx, width, height) => {
          const img = imageRef.current;
          if (!img || !img.complete || !img.naturalWidth) return false;
          paintCover(ctx, img, img.naturalWidth, img.naturalHeight, width, height);
          return true;
        },
      });
      return () => setBackdropSource(null);
    }
    if (isVideo) {
      setBackdropSource({
        intervalMs: waitingDeferred ? 800 : 500,
        paint: (ctx, width, height) => {
          if (waitingDeferred) {
            const img = startupImageRef.current;
            if (!img || !img.complete || !img.naturalWidth) return false;
            paintCover(ctx, img, img.naturalWidth, img.naturalHeight, width, height);
            return true;
          }
          const video = videoRef.current;
          if (!video || !video.videoWidth) return false;
          paintCover(ctx, video, video.videoWidth, video.videoHeight, width, height);
          return true;
        },
      });
      return () => setBackdropSource(null);
    }
    setBackdropSource(null);
    return () => setBackdropSource(null);
  }, [isImage, isVideo, bg.image, bg.videoName, videoUrl, waitingDeferred, startupImage]);

  return (
    <div className="pointer-events-none fixed inset-0 isolate overflow-hidden bg-[#05080f]" aria-hidden="true">
      {isVideo ? (
        <>
          {startupImage && (!videoUrl || waitingDeferred) && (
            <img
              key={startupImage}
              src={startupImage}
              alt=""
              draggable={false}
              decoding="async"
              className="bg-image lg-bg-fade"
              data-video-startup="true"
            />
          )}
          {videoUrl && !waitingDeferred && (
            <video
              key={videoUrl}
              ref={videoRef}
              className="lg-bg-fade absolute inset-0 h-full w-full object-cover"
              src={videoUrl}
              poster={bg.videoPoster ?? undefined}
              autoPlay
              loop
              muted={!videoAudible || mutedByPolicy || pageHidden}
              playsInline
              disablePictureInPicture
              preload="auto"
              onError={() => setVideoUrl(null)}
              data-lg-wallpaper="true"
              data-wallpaper-silenced-by-music={silencedByMusic ? 'true' : 'false'}
              data-video-deferred={deferActive ? 'true' : 'false'}
            />
          )}
          {!startupImage && !videoUrl && (
            <div
              className="absolute inset-0"
              style={{ background: 'radial-gradient(120% 120% at 50% 10%, #0a1524 0%, #05080f 68%, #03050a 100%)' }}
            />
          )}
        </>
      ) : isImage ? (
        <img
          key={bg.imageId ?? 'image-current'}
          src={bg.image ?? undefined}
          alt=""
          draggable={false}
          decoding="async"
          className="bg-image lg-bg-fade"
        />
      ) : (
        <>
          <div
            key={preset?.id ?? 'default'}
            className="lg-bg-fade absolute inset-0"
            data-bg-preset={preset?.id ?? 'default'}
            style={{
              background:
                preset?.base ??
                'linear-gradient(168deg, #0e1b30 0%, #0a1424 42%, #070c17 76%, #05070f 100%)',
            }}
          />
          {wellsReady && (
            <>
          {/* 主光：冷月光，压在大标题与搜索区背后 */}
          <div
            className="light-well"
            style={{
              width: '76vw',
              height: '76vw',
              top: '-26vw',
              left: '8vw',
              background:
                preset?.wells[0] ??
                'radial-gradient(circle, rgba(124,156,196,0.26) 0%, rgba(124,156,196,0.09) 38%, transparent 70%)',
              animation: 'drift-a 26s ease-in-out infinite',
            }}
          />

          {/* 侧光：右侧偏深，给 DeepSeek / 便签卡借光 */}
          <div
            className="light-well"
            style={{
              width: '58vw',
              height: '58vw',
              top: '6vh',
              right: '-20vw',
              background:
                preset?.wells[1] ??
                'radial-gradient(circle, rgba(51,81,122,0.42) 0%, rgba(51,81,122,0.14) 40%, transparent 72%)',
              animation: 'drift-b 30s ease-in-out infinite',
            }}
          />

          {/* 底光：托住快捷启动，避免下半屏死黑 */}
          <div
            className="light-well"
            style={{
              width: '84vw',
              height: '52vw',
              bottom: '-30vw',
              left: '12vw',
              background:
                preset?.wells[2] ??
                'radial-gradient(circle, rgba(58,96,150,0.34) 0%, rgba(58,96,150,0.10) 42%, transparent 72%)',
              animation: 'drift-c 34s ease-in-out infinite',
            }}
          />

          {/* 极光带：横向光带缓慢横移，给玻璃持续变化的折射内容 */}
          <div
            className="light-well"
            style={{
              width: '150vw',
              height: '42vh',
              top: '34vh',
              left: '-30vw',
              borderRadius: '50%',
              background:
                'radial-gradient(58% 100% at 50% 50%, rgba(92,140,196,0.20) 0%, rgba(92,140,196,0.06) 46%, transparent 74%)', // keep aurora
              transform: 'rotate(-7deg)',
              animation: 'drift-a 34s ease-in-out infinite',
            }}
          />

          {/* 唯一的暖色：小面积香槟金，和界面强调色呼应 */}
          <div
            className="light-well"
            style={{
              width: '26vw',
              height: '26vw',
              top: '38vh',
              left: '60vw',
              background:
                preset?.wells[3] ??
                'radial-gradient(circle, rgba(228,184,99,0.13) 0%, rgba(228,184,99,0.04) 42%, transparent 74%)',
              animation: 'drift-c 20s ease-in-out infinite reverse',
            }}
          />
            </>
          )}
        </>
      )}

      {wellsReady && (
        <>
      {/* 暗化：给玻璃上的文字留出对比度 */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(125% 125% at 50% 42%, rgba(6,10,19,${dim}) 22%, rgba(6,10,19,${
            dim + 0.14
          }) 100%)`,
        }}
      />

      {/* 边缘暗角：把视线收到中间；图片模式收窄，避免把亮色壁纸压成灰片 */}
      <div
        className="absolute inset-0"
        style={{
          boxShadow: isImage
            ? 'inset 0 0 18vw 4vw rgba(2,5,12,0.24)'
            : 'inset 0 0 22vw 7vw rgba(2,5,12,0.55)',
        }}
      />

      <div className="grain" style={{ opacity: bg.grain }} />
        </>
      )}
    </div>
  );
}
