import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { QUICK_LIMIT, useAppStore, type QuickItem } from '../../store/useAppStore';
import {
  downloadSvg,
  fileToDataUrl,
  iconUrlToDataUrl,
  rasterToSvg,
  siteFaviconUrl,
} from '../../lib/siteIcon';
import { pickLocalFile, pickLocalFolder } from '../../lib/localFiles';
import { cx, hostOf, normalizeUrl } from '../../lib/format';
import { spring, useTransition } from '../../hooks/useMotion';
import { GlassSelect } from '../GlassSelect';
import { QuickIcon } from '../QuickIcon';
import { useConfirm } from '../ConfirmDialog';
import { useCardSettingsDirty } from './dirty';
import { CardNote, CardSection } from './ui';

/**
 * 快捷启动卡的完整管理面板。
 * 入口、文件夹、本地文件与图标都放在这里；设置页不再单独铺一段。
 */
export function QuickLaunchCardSettings() {
  const quick = useAppStore((state) => state.quick);
  const quickFolders = useAppStore((state) => state.quickFolders);
  const addQuick = useAppStore((state) => state.addQuick);
  const updateQuick = useAppStore((state) => state.updateQuick);
  const removeQuick = useAppStore((state) => state.removeQuick);
  const addQuickFolder = useAppStore((state) => state.addQuickFolder);
  const removeQuickFolder = useAppStore((state) => state.removeQuickFolder);
  const moveQuickToFolder = useAppStore((state) => state.moveQuickToFolder);
  const pushToast = useAppStore((state) => state.pushToast);

  const [quickName, setQuickName] = useState('');
  const [quickUrl, setQuickUrl] = useState('');
  const [quickError, setQuickError] = useState('');
  const [folderName, setFolderName] = useState('');
  const [iconEditing, setIconEditing] = useState<string | null>(null);
  const [iconBusy, setIconBusy] = useState<string | null>(null);
  const { ask, dialog: confirmDialog } = useConfirm();
  useCardSettingsDirty(Boolean(quickName.trim() || quickUrl.trim() || folderName.trim()));
  const iconFileRef = useRef<HTMLInputElement>(null);
  const t = useTransition(spring);

  const addQuickItem = () => {
    const normalized = normalizeUrl(quickUrl);
    if (!normalized) {
      setQuickError('请输入完整网址，例如 github.com');
      return;
    }
    if (quick.length >= QUICK_LIMIT) {
      setQuickError(`最多 ${QUICK_LIMIT} 个快捷入口`);
      return;
    }
    addQuick({ id: `q-${Date.now()}`, title: quickName.trim() || hostOf(normalized), url: normalized });
    setQuickName('');
    setQuickUrl('');
    setQuickError('');
    pushToast({ title: '已添加快捷入口', tone: 'ok' });
  };

  /** 抓站点图标：先读缓存，存成原始彩色位图；想转线稿再走下一步 */
  const grabSiteIcon = async (item: QuickItem) => {
    if (item.kind === 'file' || item.kind === 'dir') return;
    const source = siteFaviconUrl(item.url, 64);
    if (!source) {
      pushToast({ title: '这个入口没有可抓取的网站图标', detail: '本地文件请用「上传图片」', tone: 'info' });
      return;
    }
    setIconBusy(item.id);
    try {
      const data = await iconUrlToDataUrl(source);
      updateQuick(item.id, { icon: data, iconColor: true });
      pushToast({ title: `已读取 ${item.title} 的网站图标`, tone: 'ok' });
    } catch (error) {
      pushToast({
        title: '图标抓取失败',
        detail: error instanceof Error ? error.message : String(error),
        tone: 'error',
      });
    } finally {
      setIconBusy(null);
    }
  };

  const traceIconToSvg = async (item: QuickItem) => {
    const source = item.icon && /^data:image\//.test(item.icon) ? item.icon : siteFaviconUrl(item.url, 64);
    if (!source) {
      pushToast({ title: '先抓取图标，再转 SVG', tone: 'info' });
      return;
    }
    setIconBusy(item.id);
    try {
      const svg = await rasterToSvg(source, 96);
      updateQuick(item.id, { icon: svg, iconColor: false });
      pushToast({ title: '已转成线稿 SVG', detail: '透明底、灰白单色，可点「保存 SVG」导出', tone: 'ok' });
    } catch (error) {
      pushToast({ title: 'SVG 转换失败', detail: error instanceof Error ? error.message : String(error), tone: 'error' });
    } finally {
      setIconBusy(null);
    }
  };

  return (
    <>
      <CardSection
      title="入口与文件夹"
      hint="数量变多时卡片会自动加行、加列；重复网址会自动去重。图标可以读取网站 favicon，也能转成透明底灰白线稿。"
    >
      {quick.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/[0.12] px-3 py-3 text-[11.5px] text-[rgb(var(--lg-fg-rgb)/0.5)]">
          还没有快捷入口，下面添加第一个。
        </p>
      ) : (
        <>
          <ul className="space-y-1.5">
            {quick.map((item) => (
              <li key={item.id} className="rounded-xl border border-white/[0.09] bg-white/[0.04] px-2.5 py-1.5">
                <div className="flex items-center gap-2">
                  <span className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full border border-white/[0.12] bg-white/[0.07]">
                    <QuickIcon item={item} size={16} />
                  </span>
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="truncate text-[11.5px] text-[rgb(var(--lg-fg-rgb)/0.82)]">{item.title}</p>
                    <p className="truncate text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.45)]">
                      {item.kind === 'file'
                        ? '本地文件 · 点击用浏览器打开'
                        : item.kind === 'dir'
                          ? '本地文件夹 · 点击展开内容'
                          : item.url}
                    </p>
                  </div>

                  {item.kind !== 'file' && item.kind !== 'dir' && (
                    <button
                      type="button"
                      onClick={() => setIconEditing((current) => (current === item.id ? null : item.id))}
                      aria-label={`设置 ${item.title} 的图标`}
                      aria-expanded={iconEditing === item.id}
                      title="读取网站图标 / 上传图片 / 转成 SVG"
                      className={cx(
                        'grid h-6 w-6 shrink-0 place-items-center rounded-full border transition-colors duration-300',
                        iconEditing === item.id
                          ? 'border-[#E4B863]/[0.5] bg-[#E4B863]/[0.16] text-[#F3DCA8]'
                          : 'border-white/[0.12] text-[rgb(var(--lg-fg-rgb)/0.5)] hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]',
                      )}
                    >
                      <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                        <rect x="1.2" y="2" width="9.6" height="8" rx="2" stroke="currentColor" strokeWidth="1.1" />
                        <circle cx="4" cy="4.7" r="0.9" fill="currentColor" />
                        <path d="m2.4 8.8 2.4-2.4 1.8 1.7 1.4-1.2 2.2 1.9" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
                      </svg>
                    </button>
                  )}

                  <GlassSelect
                    value={item.folder ?? ''}
                    options={[
                      { value: '', label: '未分组' },
                      ...quickFolders.map((folder) => ({ value: folder.id, label: folder.title })),
                    ]}
                    onChange={(next) => moveQuickToFolder(item.id, next || null)}
                    label={`${item.title} 所属文件夹`}
                    menuWidth={136}
                    className="max-w-[90px] shrink-0"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void ask({
                        title: `移除「${item.title}」？`,
                        description: '只会从快捷启动里拿掉这一项，不会删除网站、文件或文件夹本身。移除后可以用撤销找回。',
                        confirmLabel: '移除',
                        tone: 'danger',
                      }).then((confirmed) => {
                        if (!confirmed) return;
                        removeQuick(item.id);
                        if (iconEditing === item.id) setIconEditing(null);
                        pushToast({ title: `已移除 ${item.title}`, detail: '按 Ctrl+Z 可以撤销', tone: 'info' });
                      });
                    }}
                    aria-label={`移除 ${item.title}`}
                    className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.55)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]"
                  >
                    ×
                  </button>
                </div>

                {iconEditing === item.id && item.kind !== 'file' && item.kind !== 'dir' && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    transition={t}
                    className="overflow-hidden"
                  >
                    <div className="mt-2 rounded-xl border border-white/[0.07] bg-[#0B1322]/[0.26] p-2">
                      <div className="flex items-center gap-2">
                        <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/[0.1] bg-white/[0.05]">
                          <QuickIcon item={item} size={20} />
                        </span>
                        <p className="min-w-0 flex-1 text-[9.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.45)]">
                          {iconBusy === item.id
                            ? '正在处理图标…'
                            : item.iconColor
                              ? '当前使用抓取或上传的彩色图标'
                              : item.icon?.startsWith('data:image/svg')
                                ? '当前是透明底灰白线稿'
                                : '当前是随包单色图标；可读取网站图标，或上传自己的图'}
                        </p>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={iconBusy === item.id}
                          onClick={() => void grabSiteIcon(item)}
                          className="rounded-full border border-white/[0.13] bg-white/[0.05] px-2 py-1 text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.72)] transition-colors duration-300 hover:bg-white/[0.11] disabled:opacity-45"
                        >
                          读取网站图标
                        </button>
                        <button
                          type="button"
                          disabled={iconBusy === item.id}
                          onClick={() => void traceIconToSvg(item)}
                          className="rounded-full border border-[#E4B863]/[0.35] bg-[#E4B863]/[0.12] px-2 py-1 text-[9.5px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.2] disabled:opacity-45"
                        >
                          转成线稿 SVG
                        </button>
                        <button
                          type="button"
                          onClick={() => iconFileRef.current?.click()}
                          className="rounded-full border border-white/[0.13] bg-white/[0.05] px-2 py-1 text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.72)] transition-colors duration-300 hover:bg-white/[0.11]"
                        >
                          上传图片
                        </button>
                        {item.icon && (
                          <button
                            type="button"
                            onClick={() => updateQuick(item.id, { icon: undefined, iconColor: undefined })}
                            className="rounded-full border border-white/[0.11] px-2 py-1 text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.45)] transition-colors duration-300 hover:bg-white/[0.09] hover:text-[rgb(var(--lg-fg-rgb)/0.75)]"
                          >
                            恢复默认
                          </button>
                        )}
                        {item.icon?.startsWith('data:image/svg') && (
                          <button
                            type="button"
                            onClick={() => downloadSvg(item.icon ?? '', item.title)}
                            className="rounded-full border border-white/[0.11] px-2 py-1 text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.55)] transition-colors duration-300 hover:bg-white/[0.09]"
                          >
                            保存 SVG
                          </button>
                        )}
                      </div>
                      <p className="mt-1.5 text-[8.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.32)]">
                        「转成线稿 SVG」会去掉纯色或深色底，只留透明底的灰白轮廓；彩色图标用「读取网站图标」。
                      </p>
                    </div>
                  </motion.div>
                )}
              </li>
            ))}
          </ul>

          <input
            ref={iconFileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon"
            className="hidden"
            aria-label="上传快捷入口图标"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              const id = iconEditing;
              event.target.value = '';
              if (!file || !id) return;
              try {
                const data = await fileToDataUrl(file);
                updateQuick(id, { icon: data, iconColor: true });
                pushToast({ title: '图标已换上', detail: file.name, tone: 'ok' });
              } catch (error) {
                pushToast({ title: '图标读取失败', detail: error instanceof Error ? error.message : String(error), tone: 'error' });
              }
            }}
          />
        </>
      )}

      {/* 文件夹：把入口成组塞进去，卡片上就是一个可展开的方块 */}
      <div className="rounded-2xl border border-white/[0.09] bg-white/[0.04] p-2.5">
        <p className="text-[11px] text-[rgb(var(--lg-fg-rgb)/0.55)]">文件夹</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            value={folderName}
            onChange={(event) => setFolderName(event.target.value.slice(0, 24))}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              if (addQuickFolder(folderName)) {
                pushToast({ title: `已新建文件夹「${folderName.trim()}」`, tone: 'ok' });
                setFolderName('');
              }
            }}
            placeholder="文件夹名，如 工作"
            aria-label="新建快捷文件夹"
            className="h-8 min-w-0 flex-1 rounded-lg border border-white/[0.11] bg-white/[0.07] px-2.5 text-[11.5px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.5)] focus:border-white/[0.3] focus:outline-none"
          />
          <button
            type="button"
            aria-label="新建快捷文件夹"
            onClick={() => {
              if (addQuickFolder(folderName)) {
                pushToast({ title: `已新建文件夹「${folderName.trim()}」`, tone: 'ok' });
                setFolderName('');
              } else {
                pushToast({ title: '先写个名字（最多 8 个文件夹）', tone: 'info' });
              }
            }}
            className="h-8 shrink-0 rounded-lg border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.15] px-3 text-[11px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.24]"
          >
            新建
          </button>
        </div>
        {quickFolders.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {quickFolders.map((folder) => (
              <span
                key={folder.id}
                className="flex items-center gap-1 rounded-full border border-white/[0.11] bg-white/[0.05] py-[3px] pl-2 pr-1 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.72)]"
              >
                {folder.title}
                <span className="tnum text-[9px] text-[rgb(var(--lg-fg-rgb)/0.4)]">
                  {quick.filter((item) => item.folder === folder.id).length}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void ask({
                      title: `解散「${folder.title}」？`,
                      description: '文件夹会消失，里面的入口回到未分组，不会删除入口本身。解散后可以用撤销找回。',
                      confirmLabel: '解散文件夹',
                      tone: 'danger',
                    }).then((confirmed) => {
                      if (!confirmed) return;
                      removeQuickFolder(folder.id);
                      pushToast({ title: `已解散「${folder.title}」`, detail: '入口回到未分组，按 Ctrl+Z 可以撤销', tone: 'info' });
                    });
                  }}
                  aria-label={`解散文件夹 ${folder.title}`}
                  className="grid h-4 w-4 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.4)] hover:bg-white/[0.13] hover:text-[rgb(var(--lg-fg-rgb))]"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <p className="mt-2 text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.4)]">
          在上面的下拉里选文件夹；卡片上点文件夹方块就能展开里面的入口。
        </p>
      </div>

      <div className="rounded-2xl border border-white/[0.09] bg-white/[0.04] p-2.5">
        <div className="flex flex-wrap gap-2">
          <input
            value={quickName}
            onChange={(event) => setQuickName(event.target.value)}
            placeholder="名称（可留空）"
            aria-label="快捷入口名称"
            className="h-8 w-[112px] min-w-0 flex-1 rounded-lg border border-white/[0.11] bg-white/[0.07] px-2.5 text-[11.5px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.5)] focus:border-white/[0.3] focus:outline-none"
          />
          <input
            value={quickUrl}
            onChange={(event) => {
              setQuickUrl(event.target.value);
              setQuickError('');
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') addQuickItem();
            }}
            placeholder="网址，如 github.com"
            aria-label="快捷入口网址"
            className="h-8 w-[150px] min-w-0 flex-1 rounded-lg border border-white/[0.11] bg-white/[0.07] px-2.5 text-[11.5px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.5)] focus:border-white/[0.3] focus:outline-none"
          />
          <button
            type="button"
            onClick={addQuickItem}
            className="h-8 shrink-0 rounded-lg border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.15] px-3 text-[11px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.24]"
          >
            添加
          </button>
        </div>
        {quickError && <p className="mt-2 text-[10.5px] text-[#FFB4A8]">{quickError}</p>}
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={async () => {
              try {
                const picked = await pickLocalFile();
                if (!picked) return;
                addQuick({
                  id: `q-local-${Date.now().toString(36)}`,
                  title: picked.name,
                  url: '',
                  kind: 'file',
                  localKey: picked.key,
                });
                pushToast({ title: `已添加文件「${picked.name}」`, detail: '点击会用浏览器打开；HTML 直接渲染', tone: 'ok' });
              } catch (error) {
                pushToast({ title: '添加文件失败', detail: error instanceof Error ? error.message : String(error), tone: 'error' });
              }
            }}
            className="rounded-full border border-white/[0.13] bg-white/[0.05] px-2.5 py-1 text-[10px] text-[rgb(var(--lg-fg-rgb)/0.7)] transition-colors duration-300 hover:bg-white/[0.11]"
          >
            + 本地文件
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                const picked = await pickLocalFolder();
                if (!picked) return;
                addQuick({
                  id: `q-local-${Date.now().toString(36)}`,
                  title: picked.name,
                  url: '',
                  kind: 'dir',
                  localKey: picked.key,
                });
                pushToast({ title: `已添加文件夹「${picked.name}」`, detail: '点击在卡片里展开', tone: 'ok' });
              } catch (error) {
                pushToast({ title: '添加文件夹失败', detail: error instanceof Error ? error.message : String(error), tone: 'error' });
              }
            }}
            className="rounded-full border border-white/[0.13] bg-white/[0.05] px-2.5 py-1 text-[10px] text-[rgb(var(--lg-fg-rgb)/0.7)] transition-colors duration-300 hover:bg-white/[0.11]"
          >
            + 本地文件夹
          </button>
        </div>
        <CardNote>
          最多 {QUICK_LIMIT} 个。本地条目用浏览器文件选择器授权，句柄存在本机，重启浏览器仍然有效；HTML 文件可以直接在卡片里渲染。
        </CardNote>
      </div>
    </CardSection>
      {confirmDialog}
    </>
  );
}