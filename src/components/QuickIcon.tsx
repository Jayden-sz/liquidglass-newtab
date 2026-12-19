import { useState } from 'react';
import { iconAssetUrl, quickIconPath } from '../lib/quickIcons';
import { cx } from '../lib/format';

interface Props {
  item: { title: string; url: string; icon?: string; iconColor?: boolean; kind?: 'url' | 'file' | 'dir' };
  size?: number;
  className?: string;
}

/** 本地文件 / 文件夹用固定的线性图标，不依赖扩展名映射 */
function LocalGlyph({ kind, size }: { kind: 'file' | 'dir'; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {kind === 'dir' ? (
        <path
          d="M3.4 6.8h5.4l1.8 2.2H20.6v9.2H3.4V6.8Z"
          stroke="rgb(var(--lg-fg-rgb) / 0.82)"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      ) : (
        <>
          <path d="M6.4 3.6h7l4.2 4.2v12.6H6.4V3.6Z" stroke="rgb(var(--lg-fg-rgb) / 0.82)" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M13.2 3.8v4.2h4.2" stroke="rgb(var(--lg-fg-rgb) / 0.82)" strokeWidth="1.2" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

/** 快捷入口图标：SVG 作为遮罩着色，保持玻璃界面的单色金属质感。 */
export function QuickIcon({ item, size = 22, className }: Props) {
  const [broken, setBroken] = useState(false);
  if (item.kind === 'file' || item.kind === 'dir') {
    return (
      <span aria-hidden="true" className={cx('grid shrink-0 place-items-center', className)} style={{ width: size, height: size }}>
        <LocalGlyph kind={item.kind} size={size} />
      </span>
    );
  }
  const path = quickIconPath(item);
  if (path && item.iconColor && !broken) {
    return (
      <span
        aria-hidden="true"
        className={cx('grid shrink-0 place-items-center overflow-hidden rounded-[6px]', className)}
        style={{ width: size, height: size }}
      >
        <img
          src={iconAssetUrl(path)}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
          style={{ width: size, height: size, objectFit: 'contain' }}
        />
      </span>
    );
  }
  if (!path) {
    return (
      <span
        aria-hidden="true"
        className={cx('grid place-items-center rounded-full text-[11px] font-semibold text-[rgb(var(--lg-fg-rgb)/0.9)]', className)}
        style={{ width: size, height: size }}
      >
        {(item.title.trim() || '?').slice(0, 1)}
      </span>
    );
  }
  const url = iconAssetUrl(path);
  const mask = `url("${url}")`;
  return (
    <span
      aria-hidden="true"
      data-quick-icon={path}
      className={cx('quick-icon shrink-0', className)}
      style={{
        width: size,
        height: size,
        backgroundColor: 'rgb(var(--lg-fg-rgb) / 0.9)',
        WebkitMaskImage: mask,
        maskImage: mask,
        WebkitMaskSize: 'contain',
        maskSize: 'contain',
        WebkitMaskPosition: 'center',
        maskPosition: 'center',
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
      }}
    />
  );
}