import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n/useT';
import type { MessageKey } from '../i18n';
import { checkForUpdate, getCurrentVersion, type UpdateErrorCode, type UpdateResult } from '../lib/updates';

type CheckState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'latest'; result: UpdateResult }
  | { status: 'available'; result: UpdateResult }
  | { status: 'error'; code: UpdateErrorCode };

const ERROR_KEYS: Record<UpdateErrorCode, MessageKey> = {
  network: 'update.error.network',
  timeout: 'update.error.timeout',
  rate_limit: 'update.error.rateLimit',
  not_found: 'update.error.notFound',
  invalid: 'update.error.invalid',
  http: 'update.error.http',
};

/** 设置里的「检查更新」：只在用户点击时访问 GitHub Releases API */
export function UpdateChecker() {
  const tr = useT();
  const current = getCurrentVersion();
  const [state, setState] = useState<CheckState>({ status: 'idle' });
  const alive = useRef(true);
  const requestId = useRef(0);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const runCheck = async () => {
    const id = requestId.current + 1;
    requestId.current = id;
    setState({ status: 'checking' });
    try {
      const result = await checkForUpdate(current);
      if (!alive.current || requestId.current !== id) return;
      setState({ status: result.hasUpdate ? 'available' : 'latest', result });
    } catch (error) {
      if (!alive.current || requestId.current !== id) return;
      const code =
        error && typeof error === 'object' && 'code' in error
          ? ((error as { code?: UpdateErrorCode }).code ?? 'network')
          : 'network';
      setState({ status: 'error', code: ERROR_KEYS[code] ? code : 'network' });
    }
  };

  const checking = state.status === 'checking';

  return (
    <div data-update-checker="true">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12.5px] text-[rgb(var(--lg-fg-rgb)/0.85)]">{tr('update.title')}</p>
          <p className="mt-0.5 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.5)]">
            {tr('update.hint')} · v{current}
          </p>
        </div>
        <button
          type="button"
          data-update-action="check"
          disabled={checking}
          onClick={() => void runCheck()}
          className="shrink-0 rounded-full border border-white/[0.14] bg-white/[0.08] px-3 py-1.5 text-[11.5px] text-[rgb(var(--lg-fg-rgb)/0.86)] transition-colors duration-200 hover:bg-white/[0.16] disabled:cursor-wait disabled:opacity-55"
        >
          {checking ? tr('update.checking') : tr('update.check')}
        </button>
      </div>

      <div role="status" aria-live="polite" className="mt-2" data-update-status={state.status}>
        {state.status === 'latest' && (
          <p className="rounded-2xl border border-emerald-300/[0.22] bg-emerald-300/[0.08] px-3 py-2 text-[11.5px] text-emerald-50/90">
            {tr('update.latest', { version: state.result.latest })}
          </p>
        )}
        {state.status === 'available' && (
          <div className="rounded-2xl border border-[#E4B863]/[0.3] bg-[#E4B863]/[0.1] px-3 py-2.5">
            <p className="text-[11.5px] text-[#F7E4B8]">
              {tr('update.available', { version: state.result.latest })}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <a
                data-update-action="download"
                href={state.result.downloadUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="rounded-full border border-[#E4B863]/[0.45] bg-[#E4B863]/[0.2] px-3 py-1.5 text-[11px] font-medium text-[#FBEBCB] transition-colors hover:bg-[#E4B863]/[0.3]"
              >
                {tr('update.download')}
              </a>
              <a
                data-update-action="release"
                href={state.result.releaseUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="rounded-full border border-white/[0.16] bg-white/[0.06] px-3 py-1.5 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.8)] transition-colors hover:bg-white/[0.12]"
              >
                {tr('update.releasePage')}
              </a>
            </div>
          </div>
        )}
        {state.status === 'error' && (
          <div className="rounded-2xl border border-rose-300/[0.28] bg-rose-300/[0.08] px-3 py-2 text-[11.5px] text-rose-50/90">
            <p>{tr(ERROR_KEYS[state.code])}</p>
            <button
              type="button"
              onClick={() => void runCheck()}
              className="mt-1 text-[11px] text-rose-100/80 underline decoration-rose-100/35 underline-offset-2 hover:text-rose-50"
            >
              {tr('update.retry')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}