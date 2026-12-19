import { useCallback, useEffect, useState } from 'react';
import { GrantButton } from './GrantButton';
import { useConfirm } from './ConfirmDialog';
import { useT } from '../i18n/useT';
import { resolveLocale } from '../i18n';
import { isPermissionGranted } from '../lib/permissions';
import { useAppStore } from '../store/useAppStore';
import { captureCurrentWindow, loadStashes, restoreStash, saveStashes, type Stash } from '../lib/tabStash';
import { cx } from '../lib/format';

/** Tab Stash 面板：保存当前窗口网页标签，支持替换/合并恢复；删除与替换走 useConfirm */
export function TabStashPanel({ onClose }: { onClose: () => void }) {
  const tr = useT();
  const localePref = useAppStore((state) => state.locale);
  const pushToast = useAppStore((state) => state.pushToast);
  const { ask, dialog: confirmDialog } = useConfirm();
  const [stashes, setStashes] = useState<Stash[]>(() => loadStashes());
  const [granted, setGranted] = useState<boolean | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const refreshPermission = useCallback(() => {
    void isPermissionGranted('tabs').then((ok) => setGranted(ok));
  }, []);

  useEffect(() => {
    refreshPermission();
  }, [refreshPermission]);

  const commit = (next: Stash[]) => {
    setStashes(next);
    saveStashes(next);
  };

  const saveCurrent = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const captured = await captureCurrentWindow();
      if (!captured) {
        pushToast({ title: tr('tabstash.captureEmpty'), tone: 'info' });
        return;
      }
      captured.name = name.trim() || tr('tabstash.defaultName', { date: new Intl.DateTimeFormat(resolveLocale(localePref)).format(new Date()) });
      const next = [captured, ...stashes];
      commit(next);
      setName('');
      pushToast({ title: tr('tabstash.saved', { count: captured.tabs.length }), tone: 'ok' });
    } catch (error) {
      pushToast({ title: tr('tabstash.failed'), detail: error instanceof Error ? error.message : String(error), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const restore = (stash: Stash, mode: 'replace' | 'merge') => {
    const run = async () => {
      setBusy(true);
      try {
        const result = await restoreStash(stash, mode);
        pushToast({
          title: mode === 'replace' ? tr('tabstash.restoredReplace') : tr('tabstash.restoredMerge'),
          detail: tr('tabstash.restoreDetail', { opened: result.opened, skipped: result.skipped }),
          tone: result.opened > 0 ? 'ok' : 'info',
        });
        if (result.opened === 0 && result.skipped === 0) {
          pushToast({ title: tr('tabstash.failed'), tone: 'error' });
        }
      } catch (error) {
        pushToast({ title: tr('tabstash.failed'), detail: error instanceof Error ? error.message : String(error), tone: 'error' });
      } finally {
        setBusy(false);
      }
    };
    if (mode === 'replace') {
      void ask({
        title: tr('tabstash.confirmReplaceTitle', { name: stash.name }),
        description: tr('tabstash.confirmReplaceBody', { count: stash.tabs.length }),
        confirmLabel: tr('tabstash.replace'),
        tone: 'danger',
      }).then((confirmed) => {
        if (confirmed) void run();
      });
    } else {
      void run();
    }
  };

  const remove = (stash: Stash) => {
    void ask({
      title: tr('tabstash.confirmDeleteTitle', { name: stash.name }),
      description: tr('tabstash.confirmDeleteBody'),
      confirmLabel: tr('tabstash.delete'),
      tone: 'danger',
    }).then((confirmed) => {
      if (!confirmed) return;
      commit(stashes.filter((item) => item.id !== stash.id));
      pushToast({ title: tr('tabstash.deleted'), tone: 'info' });
    });
  };

  return (
    <div className="fixed inset-0 z-[88] flex items-center justify-center bg-black/45 p-4" data-tabstash-panel="true">
      <div role="dialog" aria-modal="true" aria-label={tr('tabstash.title')} className="glass lg-panel flex max-h-[82vh] w-[min(560px,94vw)] flex-col overflow-hidden rounded-3xl p-4">
        <div className="flex shrink-0 items-center justify-between gap-2">
          <h3 className="text-[14px] font-semibold text-[rgb(var(--lg-fg-rgb))]">{tr('tabstash.title')}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('tabstash.close')}
            className="grid h-8 w-8 place-items-center rounded-full border border-white/[0.12] bg-white/[0.08] text-[13px] text-[rgb(var(--lg-fg-rgb)/0.75)] hover:bg-white/[0.16]"
          >
            ×
          </button>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.55)]">{tr('tabstash.hint')}</p>

        {granted === false ? (
          <div className="mt-3 rounded-2xl border border-white/[0.12] bg-white/[0.05] p-3" data-tabstash-denied="true">
            <p className="text-[12px] text-[rgb(var(--lg-fg-rgb)/0.82)]">{tr('tabstash.grantTitle')}</p>
            <p className="mt-1 text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.55)]">{tr('tabstash.grantBody')}</p>
            <div className="mt-2">
              <GrantButton permission="tabs" onGranted={refreshPermission} />
            </div>
          </div>
        ) : (
          <div className="mt-3 flex shrink-0 items-center gap-2">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={tr('tabstash.namePlaceholder')}
              aria-label={tr('tabstash.nameLabel')}
              className="h-8 min-w-0 flex-1 rounded-full border border-white/[0.12] bg-white/[0.07] px-3 text-[12px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.45)] focus:outline-none"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveCurrent()}
              className="shrink-0 rounded-full border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.16] px-3 py-1.5 text-[11px] text-[#F3DCA8] hover:bg-[#E4B863]/[0.26] disabled:opacity-50"
            >
              {tr('tabstash.save')}
            </button>
          </div>
        )}

        <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {stashes.map((stash) => (
            <div key={stash.id} data-tabstash-id={stash.id} className="rounded-2xl border border-white/[0.1] bg-white/[0.05] p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 flex-1 truncate text-[12.5px] text-[rgb(var(--lg-fg-rgb)/0.88)]">{stash.name}</p>
                <span className="shrink-0 text-[10px] text-[rgb(var(--lg-fg-rgb)/0.45)]">{tr('tabstash.count', { count: stash.tabs.length })}</span>
              </div>
              <p className="mt-1 truncate text-[10px] text-[rgb(var(--lg-fg-rgb)/0.45)]">{stash.tabs.slice(0, 3).map((tab) => tab.title).join(' · ')}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  data-tabstash-restore="merge"
                  onClick={() => restore(stash, 'merge')}
                  className={cx('rounded-full border border-[#E4B863]/[0.35] bg-[#E4B863]/[0.12] px-2.5 py-1 text-[10.5px] text-[#F3DCA8] hover:bg-[#E4B863]/[0.22] disabled:opacity-50')}
                >
                  {tr('tabstash.merge')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  data-tabstash-restore="replace"
                  onClick={() => restore(stash, 'replace')}
                  className="rounded-full border border-white/[0.14] px-2.5 py-1 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.7)] hover:bg-white/[0.1] disabled:opacity-50"
                >
                  {tr('tabstash.replace')}
                </button>
                <button
                  type="button"
                  data-tabstash-delete="true"
                  onClick={() => remove(stash)}
                  className="rounded-full border border-[#FF6B5E]/[0.35] px-2.5 py-1 text-[10.5px] text-[#FFB4A8] hover:bg-[#FF6B5E]/[0.16]"
                >
                  {tr('tabstash.delete')}
                </button>
              </div>
            </div>
          ))}
          {stashes.length === 0 && (
            <p className="py-8 text-center text-[12px] text-[rgb(var(--lg-fg-rgb)/0.5)]">{tr('tabstash.empty')}</p>
          )}
        </div>
        {confirmDialog}
      </div>
    </div>
  );
}