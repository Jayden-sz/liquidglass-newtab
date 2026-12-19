import { motion } from 'framer-motion';
import { useAppStore } from '../store/useAppStore';
import { useTransition, spring } from '../hooks/useMotion';
import { EditDock } from './EditDock';
import { SpaceTabs } from './SpaceTabs';
import { useT } from '../i18n/useT';

/**
 * 顶栏只保留一个入口：设置。
 * 编辑卡片收进设置里；进入后底部浮出编辑工具条（位置 / 显隐 / 文字色）。
 */
export function TopBar() {
  const openSettings = useAppStore((state) => state.openSettings);
  const editMode = useAppStore((state) => state.editMode);
  const setEditMode = useAppStore((state) => state.setEditMode);
  const settingsOpen = useAppStore((state) => state.settingsOpen);
  const cardSettingsOpen = useAppStore((state) => state.cardSettingsOpen);
  const showDock = useAppStore((state) => state.showDock);
  const showBrand = useAppStore((state) => state.showBrand);
  const hover = useTransition(spring);
  const tr = useT();

  return (
    <>
      <header className="pointer-events-none absolute inset-x-0 top-0 z-40 flex items-start justify-between px-6 py-5 md:px-10 md:py-7">
        <div className="pointer-events-auto flex items-center gap-3">
          {showBrand && (
            <div data-brand-mark="true" className="flex items-center gap-3 opacity-60 transition-opacity duration-300 hover:opacity-85">
              <span data-brand-logo="true" className="grid h-9 w-9 place-items-center rounded-[13px] border border-white/[0.15] bg-white/[0.1] backdrop-blur-[24px]">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="3.2" y="5.4" width="17.6" height="13.2" rx="4.2" stroke="rgba(255,255,255,0.82)" strokeWidth="1.3" />
                  <path d="M6.4 8.8c3.4-1.2 8.6-1.1 11.2.6" stroke="rgba(243,220,168,0.75)" strokeWidth="1.1" strokeLinecap="round" />
                </svg>
              </span>
              <p data-brand-wordmark="true" className="text-[12px] font-medium uppercase tracking-[0.24em] text-[rgb(var(--lg-fg-rgb)/0.72)]">LiquidGlass</p>
            </div>
          )}
          {/* N7：首页不再展示顶部空间切换胶囊；DOM 保留供脚本/快捷键兼容，但不可见 */}
          <span className="hidden"><SpaceTabs /></span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <motion.button
            type="button"
            onClick={() => openSettings(true)}
            aria-label="打开设置"
            title="设置"
            className="grid h-10 w-10 place-items-center rounded-full border border-white/[0.15] bg-white/[0.1] text-[rgb(var(--lg-fg-rgb)/0.8)] backdrop-blur-[24px] hover:bg-white/[0.16] hover:text-[rgb(var(--lg-fg-rgb))]"
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.94 }}
            transition={hover}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="1.4" />
              <path
                d="M19.4 13.6a7.8 7.8 0 0 0 0-3.2l-1.7-.5-.6-1.4.8-1.6a7.9 7.9 0 0 0-2.7-1.6l-1.3 1.1h-1.6L11 5.3a7.9 7.9 0 0 0-2.7 1.6l.8 1.6-.6 1.4-1.7.5a7.8 7.8 0 0 0 0 3.2l1.7.5.6 1.4-.8 1.6A7.9 7.9 0 0 0 11 18.7l1.3-1.1h1.6l1.3 1.1a7.9 7.9 0 0 0 2.7-1.6l-.8-1.6.6-1.4z"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            </svg>
          </motion.button>
        </div>
      </header>

      {editMode && <EditDock />}

      {/* 右下浮动胶囊 Dock：不横跨画布，编辑或面板打开时自动收起 */}
      {showDock && !editMode && !settingsOpen && !cardSettingsOpen && (
        <div
          data-dock="true"
          aria-label={tr('dock.label')}
          className="fixed bottom-4 right-4 z-40 flex items-center gap-1 rounded-full border border-white/[0.14] bg-[#0A111F]/[0.72] p-1 text-[rgb(var(--lg-fg-rgb)/0.75)] shadow-[0_12px_34px_rgba(3,7,18,0.4)] backdrop-blur-[24px]"
        >
          <button
            type="button"
            onClick={() => openSettings(true)}
            aria-label={tr('dock.settings')}
            title={tr('dock.settings')}
            className="grid h-7 w-7 place-items-center rounded-full transition-colors hover:bg-white/[0.12]"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="1.4" />
              <path d="M19.4 13.6a7.8 7.8 0 0 0 0-3.2l-1.7-.5-.6-1.4.8-1.6a7.9 7.9 0 0 0-2.7-1.6l-1.3 1.1h-1.6L11 5.3a7.9 7.9 0 0 0-2.7 1.6l.8 1.6-.6 1.4-1.7.5a7.8 7.8 0 0 0 0 3.2l1.7.5.6 1.4-.8 1.6A7.9 7.9 0 0 0 11 18.7l1.3-1.1h1.6l1.3 1.1a7.9 7.9 0 0 0 2.7-1.6l-.8-1.6.6-1.4z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))}
            aria-label={tr('dock.command')}
            title={tr('dock.command')}
            className="flex h-7 items-center gap-1 rounded-full px-2 text-[10px] transition-colors hover:bg-white/[0.12]"
          >
            <span className="rounded border border-white/[0.16] px-1 text-[9px]">⌘K</span>
          </button>
          <button
            type="button"
            onClick={() => setEditMode(true)}
            aria-label={tr('dock.edit')}
            title={tr('dock.edit')}
            className="grid h-7 w-7 place-items-center rounded-full transition-colors hover:bg-white/[0.12]"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4 20h4l10.5-10.5-4-4L4 16v4Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      )}
    </>
  );
}