import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  isPermissionGranted,
  ledger,
  ledgerText,
  removeOptional,
  requestOptional,
  syncAiBridgeScripts,
  watchPermissions,
} from '../lib/permissions';
import { storageBackend } from '../lib/storage';
import { useAppStore } from '../store/useAppStore';
import { resolveLocale } from '../i18n';
import { useT } from '../i18n/useT';
import { spring, useTransition } from '../hooks/useMotion';

/** 隐私区摘要：所有数字与条目都来自 permissions-ledger.json */
export function PrivacySummary() {
  const tr = useT();
  return (
    <div className="space-y-2 text-[11.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.6)]">
      <p>{tr('privacy.storage', { storage: storageBackend })}</p>
      <p>{tr('privacy.history')}</p>
      <p>
        {tr('privacy.network', {
          count: ledger.networkEndpoints.length,
          required: ledger.hostPermissions.length,
          optional: ledger.optionalHostPermissions.length,
        })}
      </p>
      <p>{tr('privacy.contentScript', { script: ledger.contentScripts.files.join(', ') })}</p>
      <p className="text-[10px] text-[rgb(var(--lg-fg-rgb)/0.42)]">{tr('privacy.ledgerNote')}</p>
    </div>
  );
}

/** 可选权限：列出每一项、当前状态与申请/撤销按钮；拒绝后只是对应卡片降级 */
export function OptionalPermissionList() {
  const tr = useT();
  const locale = resolveLocale(useAppStore((state) => state.locale));
  const pushToast = useAppStore((state) => state.pushToast);
  const [state, setState] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(() => {
    void (async () => {
      const next: Record<string, boolean> = {};
      for (const item of ledger.optionalPermissions) {
        next[item.id] = await isPermissionGranted(item.id);
      }
      setState(next);
    })();
  }, []);

  useEffect(() => {
    refresh();
    return watchPermissions(refresh);
  }, [refresh]);

  const grant = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    const ok = await requestOptional([id]);
    await syncAiBridgeScripts();
    setBusyId(null);
    refresh();
    if (!ok) {
      pushToast({ title: tr('common.notGranted'), detail: id, tone: 'info' });
    }
  };

  const revoke = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    await removeOptional([id]);
    await syncAiBridgeScripts();
    setBusyId(null);
    refresh();
  };

  if (ledger.optionalPermissions.length === 0) {
    return <p className="text-[11.5px] text-[rgb(var(--lg-fg-rgb)/0.55)]">{tr('privacy.optionalNone')}</p>;
  }

  return (
    <ul className="space-y-2.5">
      {ledger.optionalPermissions.map((item) => {
        const granted = state[item.id] === true;
        return (
          <li
            key={item.id}
            className="rounded-xl border border-white/[0.1] bg-white/[0.05] px-3 py-2.5"
            data-permission-row={item.id}
            data-permission-granted={granted ? 'true' : 'false'}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-[12px] text-[rgb(var(--lg-fg-rgb)/0.85)]">
                {ledgerText(item.title, locale) || item.id}
                <code className="ml-1.5 text-[10px] text-[rgb(var(--lg-fg-rgb)/0.45)]">{item.id}</code>
              </span>
              {granted ? (
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => void revoke(item.id)}
                  className="shrink-0 rounded-full border border-white/[0.15] bg-white/[0.08] px-2.5 py-1 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.75)] transition-colors duration-300 hover:bg-white/[0.14] disabled:opacity-50"
                >
                  {tr('common.revoke')}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => void grant(item.id)}
                  className="shrink-0 rounded-full border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.15] px-2.5 py-1 text-[10.5px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.24] disabled:opacity-50"
                >
                  {busyId === item.id ? tr('common.granting') : tr('common.grant')}
                </button>
              )}
            </div>
            <p className="mt-1 text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.55)]">{ledgerText(item.purpose, locale)}</p>
            {item.degrade && (
              <p className="mt-1 text-[10px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.42)]">{ledgerText(item.degrade, locale)}</p>
            )}
            {item.tradeoff && (
              <p className="mt-1 text-[10px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.42)]">{ledgerText(item.tradeoff, locale)}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-semibold tracking-[0.12em] text-[rgb(var(--lg-fg-rgb)/0.75)]">{title}</p>
      <div className="mt-1.5 space-y-1.5">{children}</div>
    </div>
  );
}

/** 完整权限清单：权限、主机、内容脚本、网络端点、存储位置、许可证，全部按台账渲染 */
export function FullPermissionList({ open }: { open: boolean }) {
  const tr = useT();
  const pref = useAppStore((state) => state.locale);
  const locale = resolveLocale(pref);
  const t = useTransition(spring);
  const lc = (value: { 'zh-CN': string; 'en-US': string } | undefined) => ledgerText(value, locale);

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={t}
          className="overflow-hidden"
          data-permission-full-list="true"
        >
          <div className="mt-3 space-y-4 rounded-2xl border border-white/[0.1] bg-white/[0.04] p-3 text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.68)]">
            <Group title={`${tr('privacy.required')} (${ledger.permissions.length})`}>
              {ledger.permissions.map((item) => (
                <p key={item.id}>
                  <code className="text-[#F3DCA8]">{item.id}</code> — {lc(item.purpose)}
                </p>
              ))}
            </Group>

            <Group title={`${tr('privacy.optional')} (${ledger.optionalPermissions.length})`}>
              {ledger.optionalPermissions.map((item) => (
                <p key={item.id}>
                  <code className="text-[#F3DCA8]">{item.id}</code> — {lc(item.purpose)}
                  {item.degrade ? ` ${lc(item.degrade)}` : ''}
                  {item.tradeoff ? ` ${lc(item.tradeoff)}` : ''}
                </p>
              ))}
            </Group>

            <Group title={tr('privacy.hosts', { count: ledger.hostPermissions.length })}>
              {ledger.hostPermissions.map((item) => (
                <p key={item.origin}>
                  <code className="text-[rgb(var(--lg-fg-rgb)/0.8)]">{item.origin}</code> — {item.service}：{lc(item.purpose)}
                </p>
              ))}
            </Group>

            <Group title={`${tr('privacy.optional')} · hosts (${ledger.optionalHostPermissions.length})`}>
              {ledger.optionalHostPermissions.map((item) => (
                <p key={item.origin}>
                  <code className="text-[rgb(var(--lg-fg-rgb)/0.8)]">{item.origin}</code> — {item.service}：{lc(item.purpose)}
                </p>
              ))}
            </Group>

            <Group title="content_scripts">
              <p>
                <code>{ledger.contentScripts.id}</code> · {ledger.contentScripts.files.join(', ')} · {ledger.contentScripts.runAt} ·{' '}
                {ledger.contentScripts.registration} · {ledger.contentScripts.requiresPermissions.join(', ')}
              </p>
              <p>{lc(ledger.contentScripts.purpose)}</p>
              <p>{lc(ledger.contentScripts.tradeoff)}</p>
              <p className="text-[rgb(var(--lg-fg-rgb)/0.5)]">{ledger.contentScripts.origins.join(' · ')}</p>
            </Group>

            <Group title={`Network · ${ledger.networkEndpoints.length}`}>
              {ledger.networkEndpoints.map((item) => (
                <p key={item.origin}>
                  <code>{item.origin}{item.endpoint.startsWith('/') ? item.endpoint : ''}</code> — {item.service}：{lc(item.when)}；{lc(item.data)}
                </p>
              ))}
            </Group>

            <Group title={`Storage · ${ledger.storage.length}`}>
              {ledger.storage.map((item) => (
                <p key={`${item.location}-${item.keys.join(',')}`}>
                  <code>{item.location}</code> [{item.keys.join(', ')}] — {lc(item.what)}
                </p>
              ))}
            </Group>

            <p className="text-[rgb(var(--lg-fg-rgb)/0.45)]">
              License: {ledger.license.project} · {ledger.license.file} · {ledger.license.notices} · v{ledger.extensionVersion}
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}