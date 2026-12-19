import { useAppStore } from '../store/useAppStore';
import { t } from '../i18n';

/**
 * W2 统一动作注册表：命令面板（W3）与快捷入口共用同一份动作清单。
 * 每个动作只描述「做什么」，确认弹窗仍由调用方复用 useConfirm，不在这里另建一套。
 */
export interface CoreAction {
  id: string;
  label: string;
  category: 'layout' | 'navigate' | 'history' | 'focus';
  /** W4：与搜索框重复或仅保留给内部调用的动作不在命令面板列出 */
  hiddenInPalette?: boolean;
  run: () => void | Promise<void>;
}

export function coreActions(): CoreAction[] {
  const store = useAppStore.getState;
  return [
    {
      id: 'layout.edit',
      label: t('action.editLayout'),
      category: 'layout',
      run: () => {
        const state = store();
        state.setEditMode(!state.editMode);
      },
    },
    {
      id: 'layout.arrange',
      label: t('layout.autoArrange'),
      category: 'layout',
      run: () => window.dispatchEvent(new CustomEvent('lg:arrange-now')),
    },
    {
      id: 'page.prev',
      label: t('pager.prev'),
      category: 'navigate',
      run: () => {
        const state = store();
        state.setActivePage(Math.max(0, state.activePage - 1));
      },
    },
    {
      id: 'page.next',
      label: t('pager.next'),
      category: 'navigate',
      run: () => {
        const state = store();
        state.setActivePage(state.activePage + 1);
      },
    },
    {
      id: 'history.undo',
      label: t('action.undo'),
      category: 'history',
      run: () => store().undo(),
    },
    {
      id: 'history.redo',
      label: t('action.redo'),
      category: 'history',
      run: () => store().redo(),
    },
    {
      id: 'settings.open',
      label: t('action.openSettings'),
      category: 'navigate',
      run: () => store().openSettings(true),
    },
    {
      id: 'zen.toggle',
      label: t('command.zenOn'),
      category: 'focus',
      run: () => store().toggleZen(),
    },
  ];
}

export function runCoreAction(id: string): boolean {
  const action = coreActions().find((item) => item.id === id);
  if (!action) return false;
  void action.run();
  return true;
}

/** 供 App 监听事件（W3 命令面板可直接 dispatch 或调用 runCoreAction） */
export function installActionBridge(): () => void {
  const onRun = (event: Event) => {
    const id = (event as CustomEvent<string>).detail;
    if (id) runCoreAction(id);
  };
  window.addEventListener('lg:run-action', onRun);
  return () => window.removeEventListener('lg:run-action', onRun);
}