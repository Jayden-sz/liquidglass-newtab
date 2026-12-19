import { useEffect, useState } from 'react';
import { fetchDeepSeekBalance } from '../../lib/deepseek';
import { useAppStore } from '../../store/useAppStore';
import { useCardSettingsDirty } from './dirty';
import { CardNote, CardSection } from './ui';

/** DeepSeek 状态卡：数据模式与 Key；Key 只存本机 */
export function DeepSeekCardSettings() {
  const deepseek = useAppStore((state) => state.deepseek);
  const setDeepSeek = useAppStore((state) => state.setDeepSeek);
  const pushToast = useAppStore((state) => state.pushToast);
  const [keyDraft, setKeyDraft] = useState(deepseek.apiKey);
  useCardSettingsDirty(keyDraft.trim() !== deepseek.apiKey);
  const [testing, setTesting] = useState(false);

  useEffect(() => setKeyDraft(deepseek.apiKey), [deepseek.apiKey]);

  const test = async () => {
    const key = keyDraft.trim();
    if (!key) {
      pushToast({ title: '请先填写 API Key', tone: 'error' });
      return;
    }
    setTesting(true);
    try {
      const snap = await fetchDeepSeekBalance(key, deepseek.baseUrl);
      const info = snap.infos[0];
      pushToast({
        title: snap.available ? '连接成功' : '账号不可用',
        detail: info ? `余额 ${info.currency} ${info.total}` : '接口未返回余额信息',
        tone: snap.available ? 'ok' : 'info',
      });
    } catch (error) {
      pushToast({
        title: '连接失败',
        detail: error instanceof Error ? error.message : String(error),
        tone: 'error',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <CardSection
      title="余额与连接"
      hint="官方只提供余额接口，没有 Token 用量。填写 API Key 后会读取真实账户余额；未填写时卡片显示「未填写」。"
    >
      <input
        type="password"
        value={keyDraft}
        onChange={(event) => setKeyDraft(event.target.value)}
        onBlur={() => setDeepSeek({ apiKey: keyDraft.trim(), mode: 'live' })}
        placeholder="API Key（仅存本机）"
        aria-label="DeepSeek API Key"
        autoComplete="off"
        className="h-8 w-full rounded-lg border border-white/[0.12] bg-white/[0.08] px-2.5 text-[12px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.5)] focus:border-white/[0.3] focus:outline-none"
      />
      <button
        type="button"
        onClick={() => void test()}
        disabled={testing}
        className="rounded-full border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.15] px-3 py-1.5 text-[11.5px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.22] disabled:opacity-50"
      >
        {testing ? '连接中…' : '测试连接'}
      </button>
      <CardNote>Key 不会上传到任何第三方，只随扩展设置存在本机。</CardNote>
    </CardSection>
  );
}