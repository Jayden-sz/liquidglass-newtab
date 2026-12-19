import { useAppStore, type SpaceId } from '../store/useAppStore';
import { useT } from '../i18n/useT';
import type { MessageKey } from '../i18n';

const SPACE_IDS: SpaceId[] = ['work', 'study', 'night'];
const SPACE_KEYS: Record<SpaceId, MessageKey> = {
  work: 'space.work',
  study: 'space.study',
  night: 'space.night',
};

/** W4 C2：顶部空间 tab（Work/Study/Night）+ 数量；[ / ] 全局切换已并入 App 统一快捷键入口 */
export function SpaceTabs() {
  const tr = useT();
  const spaceId = useAppStore((state) => state.spaceId);
  const spaces = useAppStore((state) => state.spaces);
  const widgets = useAppStore((state) => state.widgets);
  const setSpace = useAppStore((state) => state.setSpace);

  const countOf = (id: SpaceId) => {
    const prefs = id === spaceId ? widgets : spaces[id]?.widgets ?? {};
    return Object.values(prefs).filter((pref) => pref?.enabled).length;
  };

  return (
    <div
      data-space-tabs="true"
      role="tablist"
      aria-label={tr('space.tabsLabel')}
      className="pointer-events-auto flex items-center gap-1 rounded-full border border-white/[0.14] bg-[#0A111F]/[0.45] p-1 backdrop-blur-[24px]"
    >
      {SPACE_IDS.map((id) => {
        const active = spaceId === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            data-space-tab={id}
            data-space-count={countOf(id)}
            onClick={() => setSpace(id)}
            className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[11px] transition-colors ${
              active ? 'bg-white/[0.18] text-[rgb(var(--lg-fg-rgb))]' : 'text-[rgb(var(--lg-fg-rgb)/0.62)] hover:bg-white/[0.09]'
            }`}
            title={tr('space.switchHint')}
          >
            <span>{tr(SPACE_KEYS[id])}</span>
            <span
              data-space-count-label={id}
              className="min-w-[16px] rounded-full bg-black/25 px-1 text-center text-[9px] leading-[15px] text-[rgb(var(--lg-fg-rgb)/0.7)]"
            >
              {countOf(id)}
            </span>
          </button>
        );
      })}
    </div>
  );
}