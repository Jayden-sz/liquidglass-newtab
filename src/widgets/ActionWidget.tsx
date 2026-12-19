import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GlassCard } from '../components/GlassCard';
import { useAppStore } from '../store/useAppStore';
import { ACTION_LIMIT, useDeskStore, type ActionItem, type ActionKind, type BuiltinAction } from '../store/useDeskStore';
import { cx, normalizeUrl } from '../lib/format';
import { spring, useMotionOK, useTransition } from '../hooks/useMotion';

const ICONS: Record<string, ReactNode> = {
  sparkle: <path d="M12 3.2l1.7 4.6 4.6 1.7-4.6 1.7L12 15.8l-1.7-4.6L5.7 9.5l4.6-1.7L12 3.2Z" />,
  timer: (
    <>
      <circle cx="12" cy="13" r="7.2" />
      <path d="M12 9.4V13l2.4 1.6M9.6 3.4h4.8" />
    </>
  ),
  sliders: <path d="M4 7h10M18 7h2M4 17h4M12 17h8M14 4.6v4.8M8 14.6v4.8" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M4 12h16M12 4c2.4 2.6 2.4 13.4 0 16M12 4c-2.4 2.6-2.4 13.4 0 16" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="10" height="10" rx="2" />
      <path d="M6 15H5a1.6 1.6 0 0 1-1.6-1.6V5A1.6 1.6 0 0 1 5 3.4h8.4A1.6 1.6 0 0 1 15 5v1" />
    </>
  ),
  folder: <path d="M3.4 6.8h5.2l1.8 2.2h10v9H3.4V6.8Z" />,
  moon: <path d="M20 13.4A8 8 0 0 1 10.6 4a8.2 8.2 0 1 0 9.4 9.4Z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M18.5 5.5l-1.4 1.4M6.9 17.1l-1.4 1.4" />
    </>
  ),
  play: <path d="M8.4 5.6v12.8L19 12 8.4 5.6Z" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 13.6a7.8 7.8 0 0 0 0-3.2l-1.7-.5-.6-1.4.8-1.6a7.9 7.9 0 0 0-2.7-1.6l-1.3 1.1h-1.6L11 5.3a7.9 7.9 0 0 0-2.7 1.6l.8 1.6-.6 1.4-1.7.5a7.8 7.8 0 0 0 0 3.2l1.7.5.6 1.4-.8 1.6a7.9 7.9 0 0 0 2.7 1.6l1.3-1.1h1.6l1.3 1.1a7.9 7.9 0 0 0 2.7-1.6l-.8-1.6.6-1.4z" />
    </>
  ),
  power: (
    <>
      <path d="M12 3.6v7" />
      <path d="M7 6.6a7.4 7.4 0 1 0 10 0" />
    </>
  ),
  leaf: <path d="M20 4.4C12 4.4 5.4 8 5.4 15.4c0 1.6.6 2.8 1.6 3.6C14 19 19.6 12.6 20 4.4Z" />,
};

const ICON_KEYS = Object.keys(ICONS);

const TONES: Array<{ id: NonNullable<ActionItem['tone']>; label: string; rgb: string }> = [
  { id: 'gold', label: '暖金', rgb: '228,184,99' },
  { id: 'mint', label: '薄荷', rgb: '143,199,180' },
  { id: 'rose', label: '玫瑰', rgb: '216,154,143' },
  { id: 'ice', label: '冰蓝', rgb: '150,178,214' },
];

const KINDS: Array<{ id: ActionKind; label: string; hint: string }> = [
  { id: 'builtin', label: '内置操作', hint: '专注、设置、换一句…' },
  { id: 'wallpaper', label: '切换壁纸', hint: '在壁纸库里轮换' },
  { id: 'url', label: '打开网址', hint: 'https://…' },
  { id: 'protocol', label: '系统链接', hint: 'ms-settings: / steam:// …' },
  { id: 'copy', label: '复制文本', hint: '命令、账号、模板' },
];

const BUILTINS: Array<{ id: BuiltinAction; label: string }> = [
  { id: 'focus-start', label: '开始专注' },
  { id: 'focus-reset', label: '专注归位' },
  { id: 'settings', label: '打开设置' },
  { id: 'edit', label: '编辑卡片' },
  { id: 'quote', label: '换一句' },
  { id: 'ambient', label: '氛围声开关' },
  { id: 'breathe', label: '呼吸引导' },
  { id: 'day-night', label: '昼夜壁纸' },
  { id: 'reload', label: '刷新页面' },
];

const emptyDraft = (): Omit<ActionItem, 'id'> => ({
  label: '',
  kind: 'url',
  value: '',
  icon: 'globe',
  tone: 'gold',
});

const toneRgb = (tone?: ActionItem['tone']): string => TONES.find((item) => item.id === tone)?.rgb ?? TONES[0].rgb;

/**
 * 动作按钮：一张卡放 1–6 个按钮，点一下做一件事。
 * 浏览器扩展不能直接执行 shell，所以「执行命令」做成复制命令；
 * 「修改系统」走 ms-settings:、steam:// 这类系统协议，由 Windows 接管。
 */
export function ActionWidget() {
  const actions = useDeskStore((state) => state.actions);
  const addAction = useDeskStore((state) => state.addAction);
  const updateAction = useDeskStore((state) => state.updateAction);
  const removeAction = useDeskStore((state) => state.removeAction);
  const bg = useAppStore((state) => state.bg);
  const setBackground = useAppStore((state) => state.setBackground);
  const selectWallpaper = useAppStore((state) => state.selectWallpaper);
  const setSchedule = useAppStore((state) => state.setSchedule);
  const openSettings = useAppStore((state) => state.openSettings);
  const setEditMode = useAppStore((state) => state.setEditMode);
  const editMode = useAppStore((state) => state.editMode);
  const pushToast = useAppStore((state) => state.pushToast);
  const [configOpen, setConfigOpen] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);
  const [busy, setBusy] = useState<string | null>(null);
  const ok = useMotionOK();
  const t = useTransition(spring);

  const cycleWallpaper = () => {
    const order = [
      ...bg.images.map((asset) => ({ kind: 'image' as const, id: asset.id })),
      ...bg.videos.map((asset) => ({ kind: 'video' as const, id: asset.id })),
    ];
    if (order.length === 0) {
      pushToast({ title: '壁纸库还是空的', detail: '先在设置 → 背景里加一张', tone: 'info' });
      return;
    }
    const currentIndex = order.findIndex((item) =>
      item.kind === 'image' ? bg.mode === 'image' && bg.imageId === item.id : bg.mode === 'video' && bg.videoId === item.id,
    );
    const next = order[(currentIndex + 1) % order.length];
    selectWallpaper(next.kind, next.id);
    setBackground({ mode: next.kind });
    pushToast({ title: '换了一张壁纸', tone: 'ok' });
  };

  const run = async (action: ActionItem) => {
    setBusy(action.id);
    try {
      if (action.kind === 'wallpaper') {
        cycleWallpaper();
        return;
      }
      if (action.kind === 'copy') {
        if (!action.value.trim()) throw new Error('这个按钮还没填要复制的文本');
        await navigator.clipboard.writeText(action.value);
        pushToast({ title: '已复制', detail: '可以直接粘贴到终端或运行框', tone: 'ok' });
        return;
      }
      if (action.kind === 'url') {
        const url = normalizeUrl(action.value);
        if (!url) throw new Error('网址不完整');
        if (chrome.tabs?.create) await chrome.tabs.create({ url });
        else window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }
      if (action.kind === 'protocol') {
        const raw = action.value.trim();
        if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) throw new Error('系统链接要带协议，例如 ms-settings:display');
        if (/^(javascript|data|vbscript):/i.test(raw)) throw new Error('出于安全考虑，不支持在链接里执行脚本');
        if (chrome.tabs?.create) await chrome.tabs.create({ url: raw });
        else window.open(raw, '_blank', 'noopener,noreferrer');
        pushToast({ title: '已交给系统处理', detail: raw, tone: 'info' });
        return;
      }
      switch (action.builtin) {
        case 'focus-start':
        case 'focus-reset':
        case 'breathe':
          window.dispatchEvent(new CustomEvent('lg:focus', { detail: action.builtin }));
          break;
        case 'quote':
          window.dispatchEvent(new CustomEvent('lg:quote-shuffle'));
          break;
        case 'ambient':
          window.dispatchEvent(new CustomEvent('lg:ambient-toggle'));
          break;
        case 'settings':
          openSettings(true);
          break;
        case 'edit':
          setEditMode(!editMode);
          break;
        case 'reload':
          window.location.reload();
          break;
        case 'day-night': {
          const schedule = bg.schedule;
          const hasPair = Boolean((schedule.dayImageId || schedule.dayVideoId) && (schedule.nightImageId || schedule.nightVideoId));
          if (!hasPair) {
            pushToast({ title: '先配一对昼夜壁纸', detail: '设置 → 背景 → 昼夜自动切换', tone: 'info' });
            break;
          }
          if (!schedule.enabled) {
            setSchedule({ enabled: true });
            pushToast({ title: '昼夜切换已开启', tone: 'ok' });
          } else {
            const hour = new Date().getHours();
            const day = schedule.dayImageId || schedule.dayVideoId;
            const night = schedule.nightImageId || schedule.nightVideoId;
            const target = hour >= schedule.dayStart && hour < schedule.nightStart ? day : night;
            const isVideo = bg.videos.some((asset) => asset.id === target);
            if (target) {
              selectWallpaper(isVideo ? 'video' : 'image', target);
              setBackground({ mode: isVideo ? 'video' : 'image' });
            }
          }
          break;
        }
        default:
          pushToast({ title: '这个按钮还没选动作', tone: 'info' });
      }
    } catch (error) {
      pushToast({
        title: '这一步没做成',
        detail: error instanceof Error ? error.message : String(error),
        tone: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const submitDraft = () => {
    const label = draft.label.trim();
    if (!label) {
      pushToast({ title: '给按钮起个名字', tone: 'info' });
      return;
    }
    if (draft.kind === 'url' && !normalizeUrl(draft.value)) {
      pushToast({ title: '网址不完整', detail: '例如 github.com', tone: 'info' });
      return;
    }
    const builtin = draft.kind === 'builtin' ? (draft.value as BuiltinAction) || 'settings' : undefined;
    const added = addAction({ ...draft, label, builtin });
    if (!added) {
      pushToast({ title: `最多 ${ACTION_LIMIT} 个按钮`, tone: 'info' });
      return;
    }
    setDraft(emptyDraft());
  };

  return (
    <GlassCard className="group relative flex h-full w-full flex-col overflow-hidden p-3.5">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <p className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-[rgb(var(--lg-fg-rgb)/0.55)]">Actions</p>
        <button
          type="button"
          onClick={() => setConfigOpen((value) => !value)}
          aria-label={configOpen ? '收起按钮设置' : '编辑动作按钮'}
          aria-expanded={configOpen}
          className="grid h-5 w-5 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.45)] transition-colors duration-200 hover:bg-white/[0.12] hover:text-[rgb(var(--lg-fg-rgb))]"
        >
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M8.2 1.8 10.2 3.8 4.6 9.4H2.6V7.4L8.2 1.8Z" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
            <path d="M1.8 10.6h8.4" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div className="mt-2 grid min-h-0 flex-1 auto-rows-fr grid-cols-2 gap-1.5 overflow-y-auto no-scrollbar">
        {actions.length === 0 && (
          <button
            type="button"
            onClick={() => setConfigOpen(true)}
            className="col-span-2 rounded-xl border border-dashed border-white/[0.16] px-2 py-3 text-[10px] text-[rgb(var(--lg-fg-rgb)/0.5)] hover:border-[#E4B863]/[0.4]"
          >
            还没有按钮，点右上角加一个
          </button>
        )}
        {actions.map((action, index) => {
          const rgb = toneRgb(action.tone);
          return (
            <motion.button
              key={action.id}
              type="button"
              onClick={() => void run(action)}
              aria-label={`执行：${action.label}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...t, delay: index * 0.025 }}
              whileHover={ok ? { y: -2 } : undefined}
              whileTap={ok ? { scale: 0.96 } : undefined}
              className="group/btn relative flex min-h-0 flex-col justify-between overflow-hidden rounded-xl border border-white/[0.12] p-2 text-left transition-colors duration-300 hover:border-white/[0.26]"
              style={{ background: `linear-gradient(150deg, rgba(${rgb},0.16), rgba(255,255,255,0.035))` }}
            >
              <span className="grid h-5 w-5 place-items-center rounded-full" style={{ background: `rgba(${rgb},0.2)`, color: `rgb(${rgb})` }} aria-hidden="true">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  {ICONS[action.icon] ?? ICONS.sparkle}
                </svg>
              </span>
              <span className="mt-1 w-full truncate text-[10px] leading-tight text-[rgb(var(--lg-fg-rgb)/0.88)]">{action.label}</span>
              <span className="mt-[1px] w-full truncate text-[7.5px] text-[rgb(var(--lg-fg-rgb)/0.36)]">
                {KINDS.find((kind) => kind.id === action.kind)?.label}
                {busy === action.id ? ' · 执行中' : ''}
              </span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover/btn:opacity-100"
                style={{ background: `radial-gradient(120% 90% at 20% 0%, rgba(${rgb},0.2), transparent 60%)` }}
              />
            </motion.button>
          );
        })}
      </div>

      <AnimatePresence>
        {configOpen && (
          <motion.div
            key="config"
            initial={ok ? { opacity: 0, y: 10 } : { opacity: 1 }}
            animate={{ opacity: 1, y: 0 }}
            exit={ok ? { opacity: 0, y: 8 } : { opacity: 0 }}
            transition={t}
            role="dialog"
            aria-label="动作按钮设置"
            className="absolute inset-0 z-30 flex flex-col rounded-glass p-3"
            style={{ background: 'linear-gradient(160deg, rgba(16,23,38,0.95), rgba(8,13,24,0.97))', backdropFilter: 'blur(20px)' }}
          >
            <div className="flex shrink-0 items-center justify-between">
              <p className="text-[10px] font-medium text-white/80">按钮设置</p>
              <button type="button" onClick={() => setConfigOpen(false)} aria-label="关闭按钮设置" className="grid h-5 w-5 place-items-center rounded-full text-white/55 hover:bg-white/[0.12] hover:text-white">
                <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M2 2l6 6M8 2 2 8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <div className="mt-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto no-scrollbar">
              {actions.map((action) => (
                <div key={action.id} className="rounded-lg border border-white/[0.1] bg-white/[0.05] p-1.5">
                  <div className="flex items-center gap-1">
                    <input
                      value={action.label}
                      onChange={(event) => updateAction(action.id, { label: event.target.value.slice(0, 18) })}
                      aria-label={`按钮名称 ${action.label}`}
                      className="h-6 min-w-0 flex-1 rounded border border-white/[0.12] bg-white/[0.07] px-1.5 text-[10px] text-white/85 focus:border-white/[0.3] focus:outline-none"
                    />
                    <select
                      value={action.icon}
                      onChange={(event) => updateAction(action.id, { icon: event.target.value })}
                      aria-label={`${action.label} 图标`}
                      className="h-6 w-[52px] shrink-0 rounded border border-white/[0.12] bg-white/[0.07] px-0.5 text-[9px] text-white/70 focus:outline-none"
                    >
                      {ICON_KEYS.map((key) => (
                        <option key={key} value={key}>
                          {key}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => removeAction(action.id)}
                      aria-label={`删除按钮 ${action.label}`}
                      className="grid h-6 w-6 shrink-0 place-items-center rounded text-white/40 hover:bg-white/[0.1] hover:text-[#FFB4A8]"
                    >
                      ×
                    </button>
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <select
                      value={action.kind}
                      onChange={(event) => {
                        const kind = event.target.value as ActionKind;
                        updateAction(action.id, { kind, value: kind === 'builtin' ? 'settings' : '' });
                      }}
                      aria-label={`${action.label} 类型`}
                      className="h-6 w-[74px] shrink-0 rounded border border-white/[0.12] bg-white/[0.07] px-0.5 text-[9px] text-white/70 focus:outline-none"
                    >
                      {KINDS.map((kind) => (
                        <option key={kind.id} value={kind.id}>
                          {kind.label}
                        </option>
                      ))}
                    </select>
                    {action.kind === 'builtin' ? (
                      <select
                        value={action.builtin ?? 'settings'}
                        onChange={(event) => updateAction(action.id, { builtin: event.target.value as BuiltinAction })}
                        aria-label={`${action.label} 动作`}
                        className="h-6 min-w-0 flex-1 rounded border border-white/[0.12] bg-white/[0.07] px-0.5 text-[9px] text-white/70 focus:outline-none"
                      >
                        {BUILTINS.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    ) : action.kind === 'wallpaper' ? (
                      <span className="flex-1 text-[8.5px] text-white/40">在壁纸库里按顺序切换</span>
                    ) : (
                      <input
                        value={action.value}
                        onChange={(event) => updateAction(action.id, { value: event.target.value })}
                        placeholder={action.kind === 'protocol' ? 'ms-settings:display' : action.kind === 'copy' ? '要复制的文本' : 'https://…'}
                        aria-label={`${action.label} 参数`}
                        className="h-6 min-w-0 flex-1 rounded border border-white/[0.12] bg-white/[0.07] px-1.5 text-[9px] text-white/80 placeholder:text-white/30 focus:border-white/[0.3] focus:outline-none"
                      />
                    )}
                  </div>
                </div>
              ))}

              <div className="rounded-lg border border-dashed border-white/[0.14] p-1.5">
                <input
                  value={draft.label}
                  onChange={(event) => setDraft({ ...draft, label: event.target.value.slice(0, 18) })}
                  placeholder="新按钮名称"
                  aria-label="新按钮名称"
                  className="h-6 w-full rounded border border-white/[0.12] bg-white/[0.07] px-1.5 text-[10px] text-white/85 placeholder:text-white/30 focus:border-white/[0.3] focus:outline-none"
                />
                <div className="mt-1 flex items-center gap-1">
                  <select
                    value={draft.kind}
                    onChange={(event) => {
                      const kind = event.target.value as ActionKind;
                      setDraft({ ...draft, kind, value: kind === 'builtin' ? 'settings' : '' });
                    }}
                    aria-label="新按钮类型"
                    className="h-6 w-[74px] shrink-0 rounded border border-white/[0.12] bg-white/[0.07] px-0.5 text-[9px] text-white/70 focus:outline-none"
                  >
                    {KINDS.map((kind) => (
                      <option key={kind.id} value={kind.id}>
                        {kind.label}
                      </option>
                    ))}
                  </select>
                  {draft.kind === 'builtin' ? (
                    <select
                      value={draft.value || 'settings'}
                      onChange={(event) => setDraft({ ...draft, value: event.target.value })}
                      aria-label="新按钮动作"
                      className="h-6 min-w-0 flex-1 rounded border border-white/[0.12] bg-white/[0.07] px-0.5 text-[9px] text-white/70 focus:outline-none"
                    >
                      {BUILTINS.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  ) : draft.kind === 'wallpaper' ? (
                    <span className="flex-1 text-[8.5px] text-white/40">不需要参数</span>
                  ) : (
                    <input
                      value={draft.value}
                      onChange={(event) => setDraft({ ...draft, value: event.target.value })}
                      placeholder={draft.kind === 'protocol' ? 'ms-settings:display' : draft.kind === 'copy' ? '要复制的文本' : 'https://…'}
                      aria-label="新按钮参数"
                      className="h-6 min-w-0 flex-1 rounded border border-white/[0.12] bg-white/[0.07] px-1.5 text-[9px] text-white/80 placeholder:text-white/30 focus:border-white/[0.3] focus:outline-none"
                    />
                  )}
                  <button
                    type="button"
                    onClick={submitDraft}
                    aria-label="添加动作按钮"
                    className="h-6 shrink-0 rounded bg-[#E4B863]/[0.25] px-2 text-[9px] text-[#F3DCA8] hover:bg-[#E4B863]/[0.36]"
                  >
                    添加
                  </button>
                </div>
                <div className="mt-1.5 flex items-center gap-1">
                  {TONES.map((tone) => (
                    <button
                      key={tone.id}
                      type="button"
                      onClick={() => setDraft({ ...draft, tone: tone.id })}
                      aria-label={`新按钮颜色 ${tone.label}`}
                      aria-pressed={draft.tone === tone.id}
                      className={cx('h-3 w-3 rounded-full border transition-transform duration-200 hover:scale-110', draft.tone === tone.id ? 'border-white/80' : 'border-white/20')}
                      style={{ backgroundColor: `rgb(${tone.rgb})` }}
                    />
                  ))}
                  <span className="ml-auto text-[7.5px] leading-tight text-white/35">命令类建议用「复制文本」</span>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </GlassCard>
  );
}