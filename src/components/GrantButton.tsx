import { useState } from 'react';
import { requestOptional } from '../lib/permissions';
import { useT } from '../i18n/useT';

/**
 * 可选权限授权按钮：只能在点击手势里调用 chrome.permissions.request。
 * 授权成功后回调 onGranted（通常用于重新加载卡片数据）。
 */
export function GrantButton({
  permission,
  origins,
  onGranted,
  label,
  compact = false,
}: {
  permission?: string;
  /** AI / 以图搜图按需授权的 host；与 permission 二选一即可 */
  origins?: string[];
  onGranted: () => void;
  label?: string;
  compact?: boolean;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);

  const click = async () => {
    if (busy) return;
    setBusy(true);
    const ok = origins && origins.length > 0 ? await requestOptional([], origins) : permission ? await requestOptional([permission]) : false;
    setBusy(false);
    if (ok) onGranted();
  };

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void click()}
      className={
        compact
          ? 'rounded-full border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.14] px-2 py-[3px] text-[10px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.24] disabled:opacity-50'
          : 'rounded-full border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.15] px-3 py-1.5 text-[11.5px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.24] disabled:opacity-50'
      }
    >
      {busy ? t('common.granting') : (label ?? t('gate.action'))}
    </button>
  );
}