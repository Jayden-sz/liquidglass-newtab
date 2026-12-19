import { useState } from 'react';
import { fetchFavFolders, type FavFolder } from '../../lib/bilibili';
import { useAppStore } from '../../store/useAppStore';
import { CardNote, CardRow, CardSection, CardSegment } from './ui';
import { cx } from '../../lib/format';

/** B 站卡：看哪个栏目，以及收藏夹 media_id */
export function BilibiliCardSettings() {
  const bilibili = useAppStore((state) => state.bilibili);
  const setBilibili = useAppStore((state) => state.setBilibili);
  const pushToast = useAppStore((state) => state.pushToast);
  const [favFolders, setFavFolders] = useState<FavFolder[]>([]);
  const [favState, setFavState] = useState<'idle' | 'loading' | 'error' | 'ready'>('idle');
  const [favMessage, setFavMessage] = useState('');

  return (
    <CardSection
      title="栏目与收藏夹"
      hint="热门是公开接口；稍后再看、历史与收藏需要先在浏览器登录 B 站，并允许带 cookie 请求。"
    >
      <CardRow label="默认栏目">
        <CardSegment
          label="B 站默认栏目"
          value={bilibili.view}
          options={[
            { value: 'popular', label: '热门' },
            { value: 'later', label: '稍后' },
            { value: 'history', label: '历史' },
            { value: 'fav', label: '收藏' },
          ]}
          onChange={(view) => setBilibili({ view })}
        />
      </CardRow>

      <CardRow label="收藏夹 ID" hint="留空时打开收藏会自动选账号里第一个。">
        <input
          value={bilibili.favId}
          onChange={(event) => setBilibili({ favId: event.target.value.replace(/[^\d]/g, '').slice(0, 24) })}
          placeholder="123456789"
          aria-label="B 站收藏夹 media_id"
          inputMode="numeric"
          className="h-8 w-[126px] rounded-lg border border-white/[0.12] bg-white/[0.08] px-2.5 text-[12px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.45)] focus:border-white/[0.3] focus:outline-none"
        />
      </CardRow>

      <div className="rounded-2xl border border-white/[0.09] bg-white/[0.04] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.6)]">从账号里选一个</p>
          <button
            type="button"
            onClick={() => {
              setFavState('loading');
              setFavMessage('');
              void fetchFavFolders().then(({ folders, error }) => {
                setFavFolders(folders);
                setFavMessage(error);
                setFavState(folders.length ? 'ready' : 'error');
              });
            }}
            disabled={favState === 'loading'}
            className="shrink-0 rounded-full border border-white/[0.13] bg-white/[0.06] px-2.5 py-1 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.8)] transition-colors duration-300 hover:bg-white/[0.12] disabled:opacity-50"
          >
            {favState === 'loading' ? '读取中…' : '读取我的收藏夹'}
          </button>
        </div>

        {favState === 'ready' && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {favFolders.map((folder) => (
              <button
                key={folder.id}
                type="button"
                onClick={() => {
                  setBilibili({ favId: folder.id, view: 'fav' });
                  pushToast({ title: `已选择收藏夹「${folder.title}」`, tone: 'ok' });
                }}
                aria-pressed={bilibili.favId === folder.id}
                className={cx(
                  'max-w-full truncate rounded-full border px-2.5 py-1 text-[10.5px] transition-colors duration-300',
                  bilibili.favId === folder.id
                    ? 'border-[#E4B863]/[0.5] bg-[#E4B863]/[0.18] text-[#F3DCA8]'
                    : 'border-white/[0.12] bg-white/[0.06] text-[rgb(var(--lg-fg-rgb)/0.72)] hover:bg-white/[0.12]',
                )}
              >
                {folder.title}
                <span className="ml-1 text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.4)]">{folder.count}</span>
              </button>
            ))}
          </div>
        )}

        {favState === 'error' && (
          <p className="mt-2 text-[10px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.5)]">
            {favMessage || '读取失败，可以先手动填上面的 ID。'}
          </p>
        )}
      </div>

      <CardNote>
        收藏夹 ID 是地址栏里 <code className="rounded bg-white/[0.08] px-1">/medialist/detail/ml123456</code> 或{' '}
        <code className="rounded bg-white/[0.08] px-1">fid=123456</code> 的那串数字。
      </CardNote>
    </CardSection>
  );
}