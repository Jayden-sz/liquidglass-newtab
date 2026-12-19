import type { Transition, Variants } from 'framer-motion';
import { useReducedMotion } from 'framer-motion';
import type { MotionSpeed } from '../store/useAppStore';
import { useAppStore } from '../store/useAppStore';

/** 统一的物理曲线：快出、微回弹，接近 iOS 的阻尼感 */
export const spring: Transition = { type: 'spring', stiffness: 380, damping: 30, mass: 0.9 };
export const gentle: Transition = { type: 'spring', stiffness: 220, damping: 26, mass: 1 };
export const snappy: Transition = { type: 'spring', stiffness: 520, damping: 34, mass: 0.7 };

export const instant: Transition = { duration: 0.001 };

/** 速度偏好只缩放刚度与时长，不改变弹簧的阻尼比，手感不会变“硬”。
 *  2026-12-19 重新校准：旧版标准（1.0）现在定义为「迅捷」；新增更慢更有层次的「舒缓」与居中的「标准」。 */
export const MOTION_SPEED_FACTOR: Record<MotionSpeed, number> = { slow: 0.38, normal: 0.65, fast: 1 };

function withSpeed(base: Transition, factor: number): Transition {
  if (factor === 1) return base;
  const t = base as { type?: string; stiffness?: number; damping?: number; duration?: number };
  if (t.type === 'spring') {
    return {
      ...base,
      stiffness: (t.stiffness ?? 380) * factor,
      damping: (t.damping ?? 30) * Math.sqrt(factor),
    } as Transition;
  }
  if (typeof t.duration === 'number') {
    return { ...base, duration: Math.max(0.08, t.duration / factor) } as Transition;
  }
  return base;
}

/** 系统偏好 + 应用内设置，任一要求减弱动效即降级 */
export function useMotionOK(): boolean {
  const systemReduced = useReducedMotion();
  const setting = useAppStore((state) => state.motion);
  if (setting === 'reduced') return false;
  return !systemReduced;
}

export function useTransition(base: Transition): Transition {
  const ok = useMotionOK();
  const speed = useAppStore((state) => state.motionSpeed);
  if (!ok) return instant;
  return withSpeed(base, MOTION_SPEED_FACTOR[speed]);
}

export const enterUp = (ok: boolean): Variants => ({
  hidden: { opacity: 0, y: ok ? 18 : 0, scale: ok ? 0.985 : 1 },
  show: { opacity: 1, y: 0, scale: 1, transition: ok ? gentle : instant },
});

export const staggerParent = (ok: boolean, stagger = 0.07): Variants => ({
  hidden: {},
  show: { transition: { staggerChildren: ok ? stagger : 0, delayChildren: ok ? 0.1 : 0 } },
});
