import { useState } from 'react';
import { GlassCard } from '../../components/GlassCard';
import { useAppStore } from '../../store/useAppStore';

/**
 * 最小可用示例：拿 store 里的数据 + GlassCard 就能得到一张跟内置卡片同材质、
 * 同样支持复制/拖动/缩放的卡片。删掉这个文件时记得同步删 custom/index.ts 的条目。
 */
export function ExampleWidget() {
  const editMode = useAppStore((state) => state.editMode);
  const [count, setCount] = useState(0);

  return (
    <GlassCard className="flex h-full w-full flex-col justify-between p-4">
      <p className="text-[10.5px] font-medium uppercase tracking-[0.22em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Example</p>
      <p className="text-[13px] text-[rgb(var(--lg-fg-rgb)/0.85)]">
        点一下这里：<span className="tnum font-medium">{count}</span>
      </p>
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setCount((value) => value + 1)}
          className="rounded-full border border-white/[0.15] bg-white/[0.1] px-3 py-1 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.85)] hover:bg-white/[0.18]"
        >
          加一
        </button>
        <span className="text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.45)]">{editMode ? '编辑模式' : '普通模式'}</span>
      </div>
    </GlassCard>
  );
}