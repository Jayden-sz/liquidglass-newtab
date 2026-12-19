import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useFxStore } from '../store/useFxStore';
import { useMotionOK } from '../hooks/useMotion';

/**
 * 专注完成：全屏光晕 + 扩散环 + 浮尘，卡片本身发光。
 * 没有弹窗、没有遮罩层，不改变任何布局；8 秒后自己退场，也可以点「知道了」。
 */
export function FocusCelebration() {
  const celebration = useFxStore((state) => state.focusCelebration);
  const clear = useFxStore((state) => state.clearFocus);
  const celebrate = useFxStore((state) => state.celebrateFocus);
  const ok = useMotionOK();

  /** 设置里的「预览专注完成」 */
  useEffect(() => {
    const onPreview = () => celebrate(25);
    window.addEventListener('lg:celebrate-preview', onPreview);
    return () => window.removeEventListener('lg:celebrate-preview', onPreview);
  }, [celebrate]);

  useEffect(() => {
    if (!celebration) return;
    document.body.dataset.focusCelebrating = '1';
    const timer = window.setTimeout(clear, 8000);
    return () => {
      window.clearTimeout(timer);
      delete document.body.dataset.focusCelebrating;
    };
  }, [celebration, clear]);

  return (
    <AnimatePresence>
      {celebration && (
        <motion.div
          key={celebration.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.5 }}
          className="pointer-events-none fixed inset-0 z-[120] overflow-hidden"
          aria-live="polite"
          role="status"
        >
          {/* 底部涌上来的一层暖光，像太阳落到桌面后面 */}
          <motion.div
            aria-hidden="true"
            className="absolute inset-0"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: [0, 0.9, 0.55], scale: [0.9, 1.05, 1] }}
            transition={{ duration: 3.2, ease: [0.16, 1, 0.3, 1] }}
            style={{
              background:
                'radial-gradient(70% 55% at 50% 78%, rgba(243,220,168,0.34) 0%, rgba(228,184,99,0.16) 38%, transparent 72%)',
            }}
          />

          {/* 两片缓慢旋转的极光，颜色只比背景亮一点 */}
          {ok && (
            <>
              <motion.div
                aria-hidden="true"
                className="absolute left-1/2 top-[62%] h-[62vmax] w-[62vmax] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[60px]"
                animate={{ rotate: [0, 360], opacity: [0.18, 0.3, 0.18] }}
                transition={{ duration: 22, repeat: Infinity, ease: 'linear' }}
                style={{ background: 'conic-gradient(from 90deg, rgba(228,184,99,0.0), rgba(228,184,99,0.32), rgba(143,199,180,0.18), rgba(228,184,99,0.0))' }}
              />
              <motion.div
                aria-hidden="true"
                className="absolute left-1/2 top-[62%] h-[42vmax] w-[42vmax] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[50px]"
                animate={{ rotate: [360, 0] }}
                transition={{ duration: 30, repeat: Infinity, ease: 'linear' }}
                style={{ background: 'conic-gradient(from 20deg, rgba(255,255,255,0.04), rgba(243,220,168,0.2), transparent 70%)' }}
              />
            </>
          )}

          {/* 从中心扩散的三圈光环 */}
          {[0, 1, 2].map((index) => (
            <motion.span
              key={index}
              aria-hidden="true"
              className="absolute left-1/2 top-1/2 h-20 w-20 rounded-full border"
              style={{ borderColor: `rgba(243,220,168,${0.42 - index * 0.1})`, x: '-50%', y: '-50%' }}
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: [0.4, 32], opacity: [0, 0.7, 0] }}
              transition={{ duration: 4.6, delay: index * 0.55, repeat: Infinity, repeatDelay: 1.4, ease: [0.16, 1, 0.3, 1] }}
            />
          ))}

          {/* 浮尘：只用 transform / opacity */}
          {ok &&
            Array.from({ length: 16 }).map((_, index) => {
              const left = 8 + ((index * 37) % 84);
              const size = 2 + ((index * 13) % 4);
              const delay = (index % 8) * 0.22;
              const rise = 18 + ((index * 11) % 22);
              return (
                <motion.span
                  key={`dust-${index}`}
                  aria-hidden="true"
                  className="absolute rounded-full"
                  style={{
                    left: `${left}%`,
                    bottom: '-4%',
                    width: size,
                    height: size,
                    backgroundColor: index % 3 === 0 ? 'rgba(168,216,185,0.9)' : 'rgba(243,220,168,0.9)',
                    filter: 'blur(0.4px)',
                  }}
                  initial={{ y: 0, opacity: 0 }}
                  animate={{ y: `-${rise + 40}vh`, opacity: [0, 0.9, 0] }}
                  transition={{ duration: 7 + (index % 4), delay, repeat: Infinity, ease: 'easeOut' }}
                />
              );
            })}

          <motion.div
            className="absolute inset-0 flex flex-col items-center justify-center px-6 pb-[4vh] text-center"
            initial={ok ? { opacity: 0, y: 18, filter: 'blur(6px)' } : { opacity: 1 }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          >
            {/* 字后面的暖色暗场：让文字从卡片里浮出来，又不把整屏压黑 */}
            <div
              aria-hidden="true"
              className="absolute left-1/2 top-1/2 h-[400px] w-[min(1040px,96vw)] -translate-x-1/2 -translate-y-1/2 rounded-[50%]"
              style={{
                background:
                  'radial-gradient(50% 50% at 50% 50%, rgba(6,6,4,0.82) 0%, rgba(6,6,4,0.46) 46%, transparent 76%)',
              }}
            />
            <p className="relative text-[10.5px] uppercase tracking-[0.5em] text-[#F3DCA8]/80">Focus Complete</p>
            <h2
              className="relative mt-3 text-[34px] font-semibold tracking-[0.04em] text-white"
              style={{ textShadow: '0 2px 30px rgba(228,184,99,0.45), 0 1px 2px rgba(0,0,0,0.4)' }}
            >
              这一轮，完成了
            </h2>
            <p className="relative mt-2 text-[13px] text-white/70">
              {celebration.minutes} 分钟 · 抬头看看远处，眼睛会谢谢你
            </p>
            <motion.button
              type="button"
              aria-label="知道了"
              onClick={clear}
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.9 }}
              whileHover={{ opacity: 1, y: -1 }}
              transition={{ delay: 1.4, duration: 0.6 }}
              className="pointer-events-auto relative mt-7 rounded-full border border-white/[0.24] bg-white/[0.06] px-4 py-1.5 text-[11.5px] text-white/85 transition-colors duration-300 hover:bg-white/[0.12]"
            >
              知道了
            </motion.button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}