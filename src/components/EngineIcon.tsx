import { iconAssetUrl } from '../lib/quickIcons';
import { cx } from '../lib/format';
import type { Engine } from '../lib/searchEngines';

interface Props {
  engine: Pick<Engine, 'name' | 'glyph' | 'icon'>;
  size?: number;
  className?: string;
}

/** 搜索引擎图标：与快捷入口同一套 SVG 遮罩着色，不加载外链图标。 */
export function EngineIcon({ engine, size = 18, className }: Props) {
  if (!engine.icon) {
    return (
      <span
        aria-hidden="true"
        className={cx('grid place-items-center rounded-full text-[11px] font-semibold', className)}
        style={{ width: size, height: size }}
      >
        {engine.glyph}
      </span>
    );
  }
  const mask = `url("${iconAssetUrl(engine.icon)}")`;
  return (
    <span
      aria-hidden="true"
      data-engine-icon={engine.icon}
      className={cx('shrink-0', className)}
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
