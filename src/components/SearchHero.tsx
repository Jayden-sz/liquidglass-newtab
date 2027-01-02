import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BUILTIN_ENGINES,
  MULTI_SEARCH_LIMIT,
  aiTargetName,
  customEngineFrom,
  engineHomeUrl,
  engineToUrl,
  findEngine,
  getEngine,
  type AiTarget,
  type Engine,
} from '../lib/searchEngines';
import { useAppStore } from '../store/useAppStore';
import { useHistoryStore, type HistoryEntry } from '../store/useHistoryStore';
import { spring, useMotionOK, useTransition, MOTION_SPEED_FACTOR } from '../hooks/useMotion';
import { useViewportWidth } from '../hooks/useEnvironment';
import { cx, directUrl } from '../lib/format';
import { firstImageFrom, prepareSearchImage, type SearchImage } from '../lib/imageDrop';
import { openAiTarget, openAiTargets } from '../lib/aiSearch';
import { openUrlsInTabs, reloadTabs } from '../lib/openTabs';
import { searchByImage } from '../lib/imageSearch';
import { GrantButton } from './GrantButton';
import { aiOriginsForTargets, areOriginsGranted, imageOriginsForProvider, requestAiBridge } from '../lib/permissions';
import { useT } from '../i18n/useT';
import type { MessageKey } from '../i18n';
import { EngineIcon } from './EngineIcon';
import { resolveBangInput } from '../lib/searchAdapters';
import { decodeVoiceError, startVoiceInput, voiceInputSupported, type VoiceSession } from '../lib/voiceInput';
import { resolveLocale } from '../i18n';

/** 可选权限弹窗最多等这么久；超时后先继续（真实浏览器里弹窗仍可点「允许」） */

/**
 * 灵动岛式搜索：收起是窄胶囊，点击展开成完整搜索条。
 * 悬停触发只挂在胶囊本体上，胶囊两侧的空白不会把搜索条撑开。
 */
export function SearchHero() {
  const engineId = useAppStore((state) => state.search.engineId);
  const customEngines = useAppStore((state) => state.search.customEngines);
  const hoverExpand = useAppStore((state) => state.search.hoverExpand);
  const multi = useAppStore((state) => state.search.multi);
  const historyAutoSearch = useAppStore((state) => state.search.historyAutoSearch);
  const voiceEnabled = useAppStore((state) => state.search.voiceEnabled);
  const localePref = useAppStore((state) => state.locale);
  const multiEngineIds = useAppStore((state) => state.search.multiEngineIds);
  const edgeLight = useAppStore((state) => state.effects.edgeLight);
  const editMode = useAppStore((state) => state.editMode);
  const setEngine = useAppStore((state) => state.setEngine);
  const setSearch = useAppStore((state) => state.setSearch);
  const pushToast = useAppStore((state) => state.pushToast);

  const history = useHistoryStore((state) => state.items);
  const addHistory = useHistoryStore((state) => state.add);
  const archiveHistory = useHistoryStore((state) => state.archive);
  const archiveAllHistory = useHistoryStore((state) => state.archiveAll);

  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [focused, setFocused] = useState(false);
  const [engineOpen, setEngineOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [image, setImage] = useState<SearchImage | null>(null);
  const [dragging, setDragging] = useState(false);
  const [readingImage, setReadingImage] = useState(false);
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const voiceRef = useRef<VoiceSession | null>(null);
  const voiceBaseRef = useRef('');
  /** W5-0 R6：编辑模式搜索栏定位偏移（仅编辑态内生效，不持久化） */
  const [editOffset, setEditOffset] = useState({ x: 0, y: 0 });
  const editDragging = useRef<{ pointerId: number; startX: number; startY: number; ox: number; oy: number } | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // N6：textarea 随内容自动增高（上限约 3 行，超出内部滚动）
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(64, Math.max(40, el.scrollHeight));
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > 64 ? 'auto' : 'hidden';
  }, [query]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const wantFocus = useRef(false);
  const dragDepth = useRef(0);
  const submitLock = useRef(false);
  const leaveTimer = useRef<number | null>(null);
  const edgeRaf = useRef<number | null>(null);
  const edgePointer = useRef<{ el: HTMLFormElement; x: number; y: number } | null>(null);
  const collapsedLayerRef = useRef<HTMLDivElement>(null);
  const expandedLayerRef = useRef<HTMLDivElement>(null);
  const t = useTransition(spring);
  const motionOK = useMotionOK();
  const motionSpeed = useAppStore((state) => state.motionSpeed);
  const expandTransition = motionOK
    ? `width ${Math.round(240 / MOTION_SPEED_FACTOR[motionSpeed])}ms cubic-bezier(0.22, 1, 0.36, 1)`
    : 'none';
  const tr = useT();
  const viewport = useViewportWidth();

  const expandedWidth = Math.max(268, Math.min(680, viewport - (viewport < 620 ? 44 : 96)));
  const collapsedWidth = Math.min(232, Math.max(180, viewport - 48));
  // N6：Shift+Enter 换行后宽度随最长行平滑增长，到 88vw/960px 上限后只增行高
  const longestLine = query.split('\n').reduce((max, line) => Math.max(max, line.length), 0);
  const multiline = query.includes('\n');
  const multilineCap = Math.max(expandedWidth, Math.min(960, viewport * 0.88));
  const multilineWidth = Math.min(multilineCap, expandedWidth + Math.min(280, Math.max(0, (longestLine - 1) * 12)) + (multiline ? 56 : 0));
  const barWidth = expanded ? (multiline ? multilineWidth : expandedWidth) : collapsedWidth;
  // 展开层始终按目标宽度布局，外层只做裁剪，避免动画中间被挤窄导致文字重排、闪烁和滚动条闪现
  const expandedLayerWidth = multiline ? multilineWidth : expandedWidth;

  const engine = getEngine(engineId, customEngines);
  const allEngines = useMemo(
    () => [...BUILTIN_ENGINES, ...customEngines.map(customEngineFrom)],
    [customEngines],
  );
  const engineGroups = useMemo(
    () => [
      { title: '网页搜索', items: allEngines.filter((item) => item.kind === 'web') },
      { title: '以图搜图', items: allEngines.filter((item) => item.kind === 'image') },
      { title: 'AI 新会话', items: allEngines.filter((item) => item.kind === 'ai') },
    ],
    [allEngines],
  );

  /** 多站同搜只接受网页 / AI，以图搜图必须先选图片，无法并发 */
  const multiEngines = useMemo(() => {
    if (!multi) return [] as Engine[];
    const list: Engine[] = [];
    for (const id of multiEngineIds) {
      const item = findEngine(id, customEngines);
      if (!item || item.kind === 'image') continue;
      if (!list.some((entry) => entry.id === item.id)) list.push(item);
      if (list.length >= MULTI_SEARCH_LIMIT) break;
    }
    return list;
  }, [customEngines, multi, multiEngineIds]);
  const multiAiTargets = useMemo(
    () =>
      multiEngines
        .filter((item) => item.kind === 'ai' && item.target)
        .map((item) => item.target as AiTarget),
    [multiEngines],
  );
  const multiCount = multiEngines.length;
  const activeHistory = useMemo(() => history.filter((item) => !item.archived), [history]);
  const archivedCount = history.length - activeHistory.length;

  const matches = useMemo(() => {
    const keyword = query.trim();
    if (!keyword) return activeHistory.slice(0, 6);
    return activeHistory.filter((item) => item.text.toLowerCase().includes(keyword.toLowerCase())).slice(0, 6);
  }, [activeHistory, query]);

  const panelOpen = expanded && focused && !engineOpen;
  const engineTotal = engineGroups.reduce((sum, group) => sum + group.items.length, 0);
  const panelTop = image ? 'calc(100% + 90px)' : 'calc(100% + 10px)';
  /** 有图片时：以图搜图引擎走进它的上传端点；AI 引擎直接发；网页引擎默认交给 DeepSeek */
  const imageTarget: AiTarget = engine.kind === 'ai' && engine.target ? engine.target : 'deepseek';
  const imageTargetName =
    multi && multiAiTargets.length > 0
      ? `${multiAiTargets.length} 个 AI`
      : engine.kind === 'image'
        ? engine.name
        : aiTargetName(imageTarget);

  const clearLeaveTimer = useCallback(() => {
    if (leaveTimer.current !== null) {
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
  }, []);

  const collapse = useCallback(() => {
    clearLeaveTimer();
    wantFocus.current = false;
    setExpanded(false);
    setFocused(false);
    setEngineOpen(false);
    setActiveIndex(-1);
  }, [clearLeaveTimer]);

  const expand = useCallback((focus = false) => {
    clearLeaveTimer();
    wantFocus.current = focus;
    setExpanded(true);
  }, [clearLeaveTimer]);

  /** 延迟收起：期间重新移入、聚焦或进入编辑模式都会取消，避免频繁进出时误收起 */
  const scheduleCollapse = useCallback((delay: number) => {
    clearLeaveTimer();
    leaveTimer.current = window.setTimeout(() => {
      leaveTimer.current = null;
      const bar = barRef.current;
      if (!bar) return;
      if (bar.matches(':hover') || rootRef.current?.contains(document.activeElement)) return;
      collapse();
    }, delay);
  }, [clearLeaveTimer, collapse]);

  useEffect(() => {
    const collapsedEl = collapsedLayerRef.current as (HTMLDivElement & { inert: boolean }) | null;
    const expandedEl = expandedLayerRef.current as (HTMLDivElement & { inert: boolean }) | null;
    if (collapsedEl) collapsedEl.inert = expanded;
    if (expandedEl) expandedEl.inert = !expanded;
  }, [expanded]);

  useEffect(
    () => () => {
      clearLeaveTimer();
      if (edgeRaf.current !== null) window.cancelAnimationFrame(edgeRaf.current);
    },
    [clearLeaveTimer],
  );

  /** W5-0 R6：进入编辑模式自动展开（不抢焦点），退出恢复收起态并清掉临时偏移 */
  useEffect(() => {
    if (editMode) {
      wantFocus.current = false;
      setExpanded(true);
    } else {
      setExpanded(false);
      setFocused(false);
      setEngineOpen(false);
      setEditOffset({ x: 0, y: 0 });
    }
  }, [editMode]);

  const onEditSearchPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!editMode) return;
    const target = event.target as HTMLElement;
    if (target.closest('input, button, textarea, a')) return;
    event.preventDefault();
    editDragging.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      ox: editOffset.x,
      oy: editOffset.y,
    };
    const onMove = (move: globalThis.PointerEvent) => {
      const drag = editDragging.current;
      if (!drag || move.pointerId !== drag.pointerId) return;
      const nx = drag.ox + (move.clientX - drag.startX);
      const ny = drag.oy + (move.clientY - drag.startY);
      // 8px 网格吸附并限制在视口内
      const maxX = Math.max(0, window.innerWidth / 2 - 120);
      const maxY = Math.max(0, window.innerHeight / 2 - 40);
      setEditOffset({
        x: Math.max(-maxX, Math.min(maxX, Math.round(nx / 8) * 8)),
        y: Math.max(-40, Math.min(maxY, Math.round(ny / 8) * 8)),
      });
    };
    const onUp = (up: globalThis.PointerEvent) => {
      if (up.pointerId !== event.pointerId) return;
      editDragging.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const acceptImage = useCallback(
    async (file: File) => {
      setReadingImage(true);
      try {
        const prepared = await prepareSearchImage(file);
        setImage(prepared);
        wantFocus.current = true;
        setExpanded(true);
        window.setTimeout(() => inputRef.current?.focus(), 80);
      } catch (error) {
        pushToast({
          title: '图片读取失败',
          detail: error instanceof Error ? error.message : String(error),
          tone: 'error',
        });
      } finally {
        setReadingImage(false);
      }
    },
    [pushToast],
  );

  useEffect(() => {
    if (!expanded) return;
    if (!wantFocus.current) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [expanded]);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      if (editMode) return;
      setEngineOpen(false);
      collapse();
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === '/' && !expanded) {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        // 有抽屉或确认弹窗盖在上面时，不把焦点抢到背后的搜索栏
        if (document.querySelector('[aria-modal="true"], [data-confirm-dialog]')) return;
        const active = document.activeElement as HTMLElement | null;
        const tag = active?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active?.isContentEditable) return;
        event.preventDefault();
        wantFocus.current = true;
        setExpanded(true);
      }
    if (event.key === 'Escape' && engineOpen) {
        event.preventDefault();
        setEngineOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [collapse, editMode, expanded, engineOpen]);

  /** 整页接收图片拖入：窗口任意位置松手都能落到搜索栏下方预览。 */
  useEffect(() => {
    const hasFiles = (event: DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes('Files') || (event.dataTransfer?.files?.length ?? 0) > 0;
    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current += 1;
      setDragging(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const onDragLeave = (event: DragEvent) => {
      if (event.relatedTarget == null) {
        dragDepth.current = 0;
        setDragging(false);
        return;
      }
      if (!hasFiles(event)) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      const file = firstImageFrom(event.dataTransfer?.files ?? null);
      if (file) void acceptImage(file);
      else pushToast({ title: '这里只接收图片', detail: '支持 PNG / JPG / WebP / GIF', tone: 'info' });
    };
    document.addEventListener('dragenter', onDragEnter);
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('dragleave', onDragLeave);
    document.addEventListener('drop', onDrop);
    return () => {
      document.removeEventListener('dragenter', onDragEnter);
      document.removeEventListener('dragover', onDragOver);
      document.removeEventListener('dragleave', onDragLeave);
      document.removeEventListener('drop', onDrop);
    };
  }, [acceptImage, pushToast]);

  const finishAiSend = () => {
    setImage(null);
    setQuery('');
    setActiveIndex(-1);
    window.setTimeout(() => inputRef.current?.focus(), 60);
  };

  /**
   * 非阻塞申请 AI 站点桥接权限：必须在用户手势的同步调用栈里调用。
   * 打开站点不等授权结果——这样无论用户拒绝、忽略还是晚点允许，页面都能先打开；
   * 若首次授权在打开之后才成功，调用方用 reloadIfNewlyGranted 重载已打开的标签页即可接管填词。
   */
  const beginAccess = (origins: string[], deniedKey: MessageKey, siteName: string) => {
    if (origins.length === 0) {
      const done = Promise.resolve(true);
      return { hadAccess: done, settled: done };
    }
    const settled = requestAiBridge(origins);
    const hadAccess = areOriginsGranted(origins);
    void settled.then((ok) => {
      if (!ok) pushToast({ title: tr(deniedKey, { site: siteName }), tone: 'info' });
    });
    return { hadAccess, settled };
  };

  /** 首次授权晚到：重载刚开的 AI 标签页（URL 仍带 lg_pending 参数），让动态注册的桥接脚本接管 */
  const reloadIfNewlyGranted = (
    access: { hadAccess: Promise<boolean>; settled: Promise<boolean> } | null,
    tabIds: number[],
  ) => {
    if (!access || tabIds.length === 0) return;
    void Promise.all([access.hadAccess, access.settled]).then(([had, ok]) => {
      if (ok && !had) {
        reloadTabs(tabIds);
        pushToast({ title: tr('search.aiGranted'), tone: 'info' });
      }
    });
  };

  /** 以图搜图上传前需要 host 权限：立即检查，不再静默等待；未授权时在搜索栏下方用 GrantButton 引导 */
  const ensureUploadAccess = async (origins: string[], deniedKey: MessageKey, siteName: string): Promise<boolean> => {
    if (origins.length === 0) return true;
    if (await areOriginsGranted(origins)) {
      setImageGrant(null);
      return true;
    }
    setImageGrant({ origins, siteName });
    pushToast({ title: tr(deniedKey, { site: siteName }), detail: tr('search.imageBody', { site: siteName }), tone: 'info' });
    return false;
  };

  const [imageGrant, setImageGrant] = useState<{ origins: string[]; siteName: string } | null>(null);

  const submit = async (
    raw?: string,
    overrideImage?: SearchImage | null,
    overrideTarget?: AiTarget,
    overrideEngineId?: string,
    forceSingle = false,
  ) => {
    const activeImage = overrideImage === undefined ? image : overrideImage;
    const rawInput = raw ?? query;
    const bang = resolveBangInput(rawInput);
    if (bang && !activeImage && !overrideTarget && !overrideEngineId) {
      window.location.href = bang.url;
      return;
    }
    const term = rawInput.trim();
    const actualEngine = getEngine(overrideEngineId ?? engineId, customEngines);

    // 空输入回车：直接去当前引擎的首页（AI → 新会话，B 站 → 主站），不塞一条空搜索
    if (!term && !activeImage) {
      if (multi && multiCount > 0 && !overrideTarget && !overrideEngineId) {
        pushToast({
          title: '多站同搜已就绪',
          detail: `已选 ${multiCount} 个站点；输入问题后回车会同时打开`,
          tone: 'info',
        });
        window.setTimeout(() => inputRef.current?.focus(), 60);
        return;
      }
      if (actualEngine.kind === 'image') {
        pushToast({ title: '先放一张图片', detail: `把图片拖进窗口，或用 ${actualEngine.name} 以图搜图`, tone: 'info' });
        return;
      }
      window.location.href = engineHomeUrl(actualEngine);
      return;
    }

    if (submitLock.current || sending || readingImage) return;

    submitLock.current = true;
    setSending(true);
    try {
      // 纯文字输入且当前是普通网页引擎：像浏览器地址栏一样直达网址，不写历史
      if (!activeImage && !overrideTarget && !(multi && multiCount > 0) && actualEngine.kind === 'web') {
        const url = directUrl(term);
        if (url) {
          window.location.href = url;
          return;
        }
      }

      // 多站同搜：AI 新会话并行填词，普通网页引擎各自打开结果页
      if (!forceSingle && multi && multiCount > 0 && !overrideTarget && !overrideEngineId) {
        if (activeImage && multiAiTargets.length === 0) {
          pushToast({
            title: '图片需要至少一个 AI 站点',
            detail: '以图搜图 / AI 识图只支持 AI 会话；请勾选一个 AI 后重试',
            tone: 'info',
          });
          return;
        }

        const webEngines = multiEngines.filter((item) => item.kind === 'web');
        let opened = 0;
        let failed = 0;

        const access = multiAiTargets.length
          ? beginAccess(
              aiOriginsForTargets(multiAiTargets),
              'search.aiDenied',
              multiAiTargets.map(aiTargetName).join(' / '),
            )
          : null;
        if (multiAiTargets.length > 0) {
          const result = await openAiTargets(
            multiAiTargets,
            term || '请描述并分析这张图片。',
            activeImage,
          );
          reloadIfNewlyGranted(access, result.tabIds);
          opened += result.opened;
          failed += result.failed;
        }

        if (!activeImage && webEngines.length > 0) {
          const result = await openUrlsInTabs(
            webEngines.map((item) => engineToUrl(item, term)),
            { activeFirst: multiAiTargets.length === 0 },
          );
          opened += result.opened;
          failed += result.failed;
        }

        if (opened === 0) {
          pushToast({
            title: '多站同搜没有打开任何页面',
            detail: '请允许 Edge 打开新标签页，或减少一次选中的站点数量',
            tone: 'error',
          });
          return;
        }

        finishAiSend();
        const names = multiEngines.map((item) => item.name).join(' · ');
        pushToast({
          title: activeImage ? `图片已同时发给 ${opened} 个 AI` : `已同时打开 ${opened} 个站点`,
          detail: failed > 0 ? `${names} · ${failed} 个被浏览器拦截` : names,
          tone: failed > 0 ? 'info' : 'ok',
        });
        return;
      }

      if (!activeImage && actualEngine.kind === 'image') {
        pushToast({ title: '请先添加图片', detail: `把图片拖进窗口，或点击相机按钮用 ${actualEngine.name} 以图搜图`, tone: 'info' });
        return;
      }

      const target = overrideTarget ?? imageTarget;

      if (activeImage) {
        // 1) 明确选了以图搜图引擎，且不是从旧 AI 图文历史复现
        if (!overrideTarget && actualEngine.kind === 'image' && actualEngine.imageProvider) {
          const allowed = await ensureUploadAccess(
            imageOriginsForProvider(actualEngine.imageProvider),
            'search.imageDenied',
            actualEngine.name,
          );
          if (!allowed) return;
          const result = await searchByImage(actualEngine.imageProvider, activeImage);
          if (result.ok) {
            await addHistory(term || `以图搜图 · ${actualEngine.name}`, activeImage, undefined, actualEngine.id);
            finishAiSend();
            pushToast({
              title: `已用 ${actualEngine.name} 以图搜图`,
              detail: '结果页已在新标签页打开',
              tone: 'ok',
            });
          } else {
            pushToast({ title: '以图搜图失败', detail: result.detail, tone: 'error' });
          }
          return;
        }

        // 2) AI 图文：新开会话；AI 提示词与图片都不写历史
        const aiTarget: AiTarget = actualEngine.kind === 'ai' && actualEngine.target ? actualEngine.target : target;
        const access = beginAccess(aiOriginsForTargets([aiTarget]), 'search.aiDenied', aiTargetName(aiTarget));
        const result = await openAiTarget(aiTarget, term || '请描述并分析这张图片。', activeImage);
        reloadIfNewlyGranted(access, result.tabIds);
        const ok = result.opened > 0;
        if (ok) {
          finishAiSend();
          pushToast({
            title: `已在新标签页打开 ${aiTargetName(aiTarget)}`,
            detail: activeImage ? '图片上传完成后会连同提示词自动发送' : '图片与提示词已交给新会话',
            tone: 'ok',
          });
        } else {
          pushToast({ title: '新标签页打开失败', detail: '请允许 Edge 打开新标签页后重试', tone: 'error' });
        }
        return;
      }

      // 3) AI 纯提示词：新开会话；同样不写搜索历史
      if ((actualEngine.kind === 'ai' && actualEngine.target) || overrideTarget) {
        const aiTarget = overrideTarget ?? actualEngine.target;
        if (!aiTarget) return;
        const access = beginAccess(aiOriginsForTargets([aiTarget]), 'search.aiDenied', aiTargetName(aiTarget));
        const result = await openAiTarget(aiTarget, term, null);
        reloadIfNewlyGranted(access, result.tabIds);
        const ok = result.opened > 0;
        if (ok) {
          finishAiSend();
          pushToast({
            title: `提示词已发给 ${actualEngine.kind === 'ai' ? actualEngine.name : aiTargetName(aiTarget)}`,
            detail: '新会话已打开，输入栏已清空',
            tone: 'ok',
          });
        } else {
          pushToast({ title: '新标签页打开失败', detail: `请检查 ${actualEngine.name} 的访问权限`, tone: 'error' });
        }
        return;
      }

      // 4) 普通网页搜索：写入加密历史后再跳转
      await addHistory(term, null, undefined, actualEngine.id);
      window.location.href = engineToUrl(actualEngine, term);
    } catch (error) {
      pushToast({
        title: '搜索操作失败',
        detail: error instanceof Error ? error.message : String(error),
        tone: 'error',
      });
    } finally {
      submitLock.current = false;
      setSending(false);
    }
  };

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (engineOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-engine-menu] button:not([disabled])')];
      if (buttons.length) {
        event.preventDefault();
        buttons[event.key === 'ArrowDown' ? 0 : buttons.length - 1].focus();
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (matches.length) setActiveIndex((index) => (index + 1) % matches.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (matches.length) setActiveIndex((index) => (index <= 0 ? matches.length - 1 : index - 1));
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      if (engineOpen) {
        setEngineOpen(false);
        return;
      }
      collapse();
      return;
    }
    if (event.key === 'Enter') {
      // M6：Shift+Enter 在输入框内换行，不提交；普通 Enter 才提交
      if (event.shiftKey) return;
      event.preventDefault();
      if (activeIndex >= 0 && matches[activeIndex]) {
        const entry = matches[activeIndex];
        void submit(entry.text, entry.image, entry.target, entry.engineId);
      } else void submit();
    }
  };

  const activeId = activeIndex >= 0 ? `lg-suggest-${activeIndex}` : undefined;
  const canSubmit =
    !sending &&
    !readingImage &&
    (image ? true : multi && multiCount > 0 ? true : engine.kind !== 'image');

  const chooseSingleEngine = (item: Engine) => {
    setEngine(item.id);
    setEngineOpen(false);
    pushToast({ title: `已切换到 ${item.name}`, tone: 'ok' });
  };

  const toggleMultiEngine = (item: Engine) => {
    if (item.kind === 'image') return;
    if (multiEngineIds.includes(item.id)) {
      if (multiEngineIds.length <= 1) {
        pushToast({ title: '至少留一个站点', detail: '多站同搜需要至少一个目标', tone: 'info' });
        return;
      }
      setSearch({ multiEngineIds: multiEngineIds.filter((id) => id !== item.id) });
      return;
    }
    if (multiEngineIds.length >= MULTI_SEARCH_LIMIT) {
      pushToast({
        title: `最多同时 ${MULTI_SEARCH_LIMIT} 个`,
        detail: '一次开太多标签页反而更难对照，先取消一个再选',
        tone: 'info',
      });
      return;
    }
    setSearch({ multiEngineIds: [...multiEngineIds, item.id] });
  };

  const enableMulti = () => {
    const valid = multiEngineIds
      .map((id) => findEngine(id, customEngines))
      .filter((item): item is Engine => !!item && item.kind !== 'image')
      .slice(0, MULTI_SEARCH_LIMIT)
      .map((item) => item.id);
    setSearch({
      multi: true,
      multiEngineIds: valid.length > 0 ? valid : ['deepseek', 'doubao', 'yuanbao'],
    });
  };

  const voiceLocale = resolveLocale(localePref) === 'en-US' ? 'en-US' : 'zh-CN';
  const startVoice = () => {
    if (listening) return;
    if (!voiceInputSupported()) {
      pushToast({
        title: voiceLocale === 'en-US' ? 'Voice input unavailable' : '当前浏览器不支持语音输入',
        detail: voiceLocale === 'en-US' ? 'Please type manually.' : '可以直接手动输入',
        tone: 'info',
      });
      return;
    }
    const base = query;
    voiceBaseRef.current = base;
    setListening(true);
    const session = startVoiceInput({
      lang: voiceLocale,
      onInterim: (text) => {
        const joiner = base && !/\s$/.test(base) ? ' ' : '';
        setQuery(`${base}${joiner}${text}`);
      },
      onFinal: (text) => {
        const joiner = base && !/\s$/.test(base) ? ' ' : '';
        setQuery(`${base}${joiner}${text}`.trim());
      },
      onError: (code) => {
        pushToast({ title: decodeVoiceError(code, voiceLocale), tone: 'info' });
      },
      onEnd: () => {
        setListening(false);
        voiceRef.current = null;
        inputRef.current?.focus();
      },
    });
    if (!session) {
      setListening(false);
      pushToast({ title: voiceLocale === 'en-US' ? 'Voice input failed to start' : '语音输入启动失败', detail: voiceLocale === 'en-US' ? 'Please type manually.' : '可以直接手动输入', tone: 'info' });
      return;
    }
    voiceRef.current = session;
  };
  const stopVoice = () => voiceRef.current?.stop();
  useEffect(() => () => voiceRef.current?.abort(), []);

  return (
    <div
      ref={rootRef}
      className={cx('relative z-30 flex justify-center', editMode && 'cursor-grab select-none active:cursor-grabbing')}
      style={{ height: 56, transform: editMode ? `translate3d(${editOffset.x}px, ${editOffset.y}px, 0)` : undefined }}
      data-hover-expand={hoverExpand ? 'on' : 'off'}
      data-edit-search={editMode ? 'true' : 'false'}
      data-edit-search-offset={`${editOffset.x},${editOffset.y}`}
      onPointerDown={onEditSearchPointerDown}
    >
      <div
        ref={barRef}
        data-expanded={expanded ? 'true' : 'false'}
        data-multiline={multiline ? 'true' : 'false'}
        style={{ width: barWidth, transition: expandTransition }}
        className="relative h-14"
        onMouseEnter={() => {
          if (!hoverExpand || editMode) return;
          clearLeaveTimer();
          if (!expanded) expand(false);
        }}
        onMouseLeave={() => {
          if (hoverExpand && expanded && !focused && !editMode) scheduleCollapse(200);
        }}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          onPointerMove={(event) => {
            if (!edgeLight) return;
            edgePointer.current = { el: event.currentTarget, x: event.clientX, y: event.clientY };
            if (edgeRaf.current !== null) return;
            edgeRaf.current = window.requestAnimationFrame(() => {
              edgeRaf.current = null;
              const pending = edgePointer.current;
              if (!pending) return;
              const rect = pending.el.getBoundingClientRect();
              if (rect.width <= 0 || rect.height <= 0) return;
              pending.el.style.setProperty('--mx', `${((pending.x - rect.left) / rect.width) * 100}%`);
              pending.el.style.setProperty('--my', `${((pending.y - rect.top) / rect.height) * 100}%`);
            });
          }}
          className={cx(
            'glass relative flex h-14 w-full items-center overflow-hidden rounded-full',
            edgeLight && 'glass-lit',
            focused && 'border-white/[0.3]',
          )}
          style={
            focused
              ? { boxShadow: '0 0 0 1px rgba(228,184,99,0.34), 0 22px 60px rgba(3,7,18,0.55), inset 0 1px 0 rgba(255,255,255,0.28)' }
              : undefined
          }
          role="search"
        >
          <div
            ref={collapsedLayerRef}
            aria-hidden={expanded}
            className={cx(
              'absolute inset-0 transition-opacity duration-100',
              expanded ? 'pointer-events-none opacity-0' : 'opacity-100',
            )}
          >
            <button
              type="button"
              tabIndex={expanded ? -1 : undefined}
              onClick={() => expand(true)}
              aria-label={`展开搜索栏，使用 ${engine.name}`}
              className="group relative flex h-full w-full items-center justify-center gap-2.5 overflow-hidden rounded-full px-4 text-[rgb(var(--lg-fg-rgb)/0.8)] transition-colors duration-300 hover:text-[rgb(var(--lg-fg-rgb))]"
            >
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-white/[0.14] bg-white/[0.08] text-[rgb(var(--lg-fg-rgb)/0.85)]">
                <EngineIcon engine={engine} size={15} />
              </span>
              {query.trim() ? (
                <span className="min-w-0 max-w-[128px] truncate text-[13px] text-[rgb(var(--lg-fg-rgb)/0.85)]">{query}</span>
              ) : (
                <span className="text-[13px] tracking-[0.06em] text-[rgb(var(--lg-fg-rgb)/0.7)]">搜索</span>
              )}
              <span
                aria-hidden="true"
                className="ml-0.5 rounded-md border border-white/[0.14] bg-white/[0.06] px-1.5 py-0.5 text-[9.5px] tracking-[0.08em] text-[rgb(var(--lg-fg-rgb)/0.55)]"
              >
                /
              </span>
              <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-full" aria-hidden="true">
                <span className="absolute -left-1/3 top-0 h-full w-1/4 skew-x-[-18deg] bg-white/[0.12] opacity-0 transition-[transform,opacity] duration-700 group-hover:translate-x-[520%] group-hover:opacity-100" />
              </span>
            </button>
          </div>

          <div
            ref={expandedLayerRef}
            aria-hidden={!expanded}
            style={{
              width: expandedLayerWidth,
              transition: expanded
                ? 'opacity 150ms ease 55ms'
                : 'opacity 80ms ease',
            }}
            className={cx(
              'absolute inset-y-0 left-0 flex items-center gap-2 px-2',
              expanded ? 'opacity-100' : 'pointer-events-none opacity-0',
            )}
          >
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={engineOpen}
                aria-label={
                  multi
                    ? `多站同搜已选 ${multiCount} 个搜索引擎，点击管理`
                    : `当前搜索引擎 ${engine.name}，点击切换`
                }
                onClick={() => setEngineOpen((value) => !value)}
                className="group relative grid h-10 w-10 shrink-0 place-items-center rounded-[16px] border border-white/[0.12] bg-white/[0.08] text-[11px] font-semibold text-[rgb(var(--lg-fg-rgb)/0.85)] transition-colors duration-300 hover:border-white/[0.25] hover:bg-white/[0.14]"
              >
                {multi ? (
                  <span className="relative grid h-[18px] w-[18px] grid-cols-2 gap-[3px]" aria-hidden="true">
                    <span className="rounded-full bg-[#F3DCA8]/90" />
                    <span className="rounded-full bg-[#F3DCA8]/60" />
                    <span className="rounded-full bg-[#F3DCA8]/75" />
                    <span className="rounded-full border border-[#F3DCA8]/60" />
                  </span>
                ) : (
                  <EngineIcon engine={engine} size={18} />
                )}
                {multi && (
                  <span className="absolute -right-1 -top-1 grid h-[15px] min-w-[15px] place-items-center rounded-full border border-[#0A0F1A]/70 bg-[#E4B863] px-1 text-[8.5px] font-semibold leading-none text-[#1B160C] shadow-[0_2px_8px_rgba(0,0,0,0.35)]">
                    {multiCount}
                  </span>
                )}
                <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-[16px]" aria-hidden="true">
                  <span className="absolute -left-1/2 top-0 h-full w-1/3 skew-x-[-18deg] bg-white/[0.2] opacity-0 transition-[transform,opacity] duration-700 group-hover:translate-x-[320%] group-hover:opacity-100" />
                </span>
              </button>

              <div className="h-6 w-[1px] shrink-0 bg-white/[0.12]" aria-hidden="true" />

              <textarea
                ref={inputRef}
                rows={1}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(-1);
                  // 输入变化立即关闭引擎菜单，把空间还给联想/搜索
                  setEngineOpen(false);
                }}
                onFocus={() => {
                  setFocused(true);
                  setEngineOpen(false);
                }}
                onBlur={(event) => {
                  const next = event.relatedTarget as HTMLElement | null;
                  if (next && rootRef.current?.contains(next)) return;
                  scheduleCollapse(140);
                }}
                onPaste={(event) => {
                  const file = firstImageFrom(event.clipboardData?.files ?? null);
                  if (file) {
                    event.preventDefault();
                    void acceptImage(file);
                  }
                }}
                onKeyDown={onInputKeyDown}
                role="combobox"
                aria-expanded={panelOpen}
                aria-controls="lg-suggest"
                aria-autocomplete="list"
                aria-activedescendant={activeId}
                aria-label="搜索关键词"
                placeholder={
                  multi
                    ? image
                      ? multiAiTargets.length > 0
                        ? `把图片同时发给 ${multiAiTargets.length} 个 AI，回车发送`
                        : '先勾选一个 AI 站点，再发送图片'
                      : `同时搜索 ${multiCount} 个站点，回车并发`
                    : image
                      ? engine.kind === 'image'
                        ? `用 ${engine.name} 以图搜图，回车发送`
                        : `给 ${imageTargetName} 描述这张图，回车发送`
                      : engine.kind === 'image'
                        ? `拖入或点击图片，用 ${engine.name} 以图搜图`
                        : engine.kind === 'ai'
                          ? `给 ${engine.name} 的提示词，留空回车直达`
                          : `用 ${engine.name} 搜索，留空回车开首页`
                }
                className="h-10 max-h-16 min-w-0 flex-1 resize-none overflow-y-hidden bg-transparent px-1.5 py-[9px] text-[15px] leading-[22px] text-[rgb(var(--lg-fg-rgb))] placeholder:text-[rgb(var(--lg-fg-rgb)/0.55)] focus:outline-none"
                autoComplete="off"
                spellCheck={false}
              />

              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setActiveIndex(-1);
                    inputRef.current?.focus();
                  }}
                  aria-label="清空输入"
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.6)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]"
                >
                  ×
                </button>
              )}

              {voiceEnabled && (
                <button
                  type="button"
                  data-voice-button="true"
                  data-listening={listening ? 'true' : 'false'}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    try {
                      event.currentTarget.setPointerCapture(event.pointerId);
                    } catch {
                      // 合成事件或旧浏览器忽略捕获
                    }
                    startVoice();
                  }}
                  onPointerUp={(event) => {
                    event.preventDefault();
                    stopVoice();
                  }}
                  onPointerCancel={stopVoice}
                  onLostPointerCapture={stopVoice}
                  onKeyDown={(event) => {
                    if (event.key !== ' ' && event.key !== 'Enter') return;
                    event.preventDefault();
                    if (!event.repeat) startVoice();
                  }}
                  onKeyUp={(event) => {
                    if (event.key !== ' ' && event.key !== 'Enter') return;
                    event.preventDefault();
                    stopVoice();
                  }}
                  aria-label={listening ? (voiceLocale === 'en-US' ? 'Listening, release to stop' : '正在听，松开停止') : voiceLocale === 'en-US' ? 'Hold to talk' : '按住说话'}
                  aria-pressed={listening}
                  title={voiceLocale === 'en-US' ? 'Hold to talk (processed by browser speech service)' : '按住说话（由浏览器语音服务识别）'}
                  className={cx(
                    'grid h-9 w-9 shrink-0 place-items-center rounded-[14px] transition-colors duration-300',
                    listening
                      ? 'bg-[#FF453A]/20 text-[#FF8A80]'
                      : 'text-[rgb(var(--lg-fg-rgb)/0.6)] hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]',
                  )}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <rect x="9" y="3.5" width="6" height="11" rx="3" stroke="currentColor" strokeWidth="1.5" />
                    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5M8.5 20.5h7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </button>
              )}

              {!image && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label={
                    multi
                      ? `添加图片，交给 ${multiAiTargets.length} 个 AI`
                      : engine.kind === 'image'
                        ? `选择图片，用 ${engine.name} 以图搜图`
                        : `添加图片，交给 ${imageTargetName} 识图`
                  }
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-[14px] text-[rgb(var(--lg-fg-rgb)/0.6)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
                    <circle cx="8.2" cy="9.2" r="1.4" fill="currentColor" />
                    <path d="m4.8 17.4 4.8-4.8 3.4 3.2 2.8-2.4 4.4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </button>
              )}

              <motion.button
                type="submit"
                disabled={!canSubmit}
                aria-label={
                  multi
                    ? image
                      ? `把图片同时发送给 ${multiAiTargets.length} 个 AI`
                      : query.trim()
                        ? `同时搜索 ${multiCount} 个站点`
                        : '多站同搜已就绪，输入问题后回车'
                    : image
                      ? engine.kind === 'image'
                        ? `用 ${engine.name} 以图搜图`
                        : `用图片发送给 ${imageTargetName} 新会话`
                      : !query.trim()
                        ? `打开 ${engine.name} 首页`
                        : engine.kind === 'ai'
                          ? `发送提示词给 ${engine.name}`
                          : engine.kind === 'image'
                            ? `请先添加图片`
                            : `搜索 ${engine.name}`
                }
                aria-busy={sending || readingImage}
                whileHover={canSubmit ? { y: -1 } : undefined}
                whileTap={canSubmit ? { scale: 0.94 } : undefined}
                transition={t}
                className={cx(
                  'grid h-10 w-10 shrink-0 place-items-center rounded-[16px] border border-[#E4B863]/[0.4] bg-[#E4B863]/[0.15] text-[#F3DCA8] shadow-[0_6px_22px_rgba(228,184,99,0.18),inset_0_1px_0_rgba(243,220,168,0.35)] transition-[background-color,border-color,opacity] duration-300',
                  canSubmit
                    ? 'hover:border-[#E4B863]/[0.6] hover:bg-[#E4B863]/[0.24]'
                    : 'cursor-not-allowed opacity-45',
                )}
              >
                {sending || readingImage ? (
                  <span className="h-4 w-4 animate-spin rounded-full border border-[#F3DCA8]/50 border-t-[#F3DCA8]" aria-hidden="true" />
                ) : image ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="m12 19.5 6.5-9.8a2.3 2.3 0 0 0-3.2-3L12 10.7l-3.3-4A2.3 2.3 0 0 0 5.5 9.7L18 19.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle cx="10.6" cy="10.6" r="6.2" stroke="currentColor" strokeWidth="1.6" />
                    <path d="M15.4 15.4 20 20" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                )}
              </motion.button>

              {expanded && (
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/svg+xml"
                  className="hidden"
                  aria-label="选择要搜索的图片"
                  onChange={(event) => {
                    const file = firstImageFrom(event.target.files);
                    if (file) void acceptImage(file);
                    event.target.value = '';
                  }}
                />
              )}
          </div>
        </form>

        {/* 图片预览：悬在搜索条正下方，不参与布局，不推挤搜索栏 */}
        <AnimatePresence>
          {image && (
            <motion.div
              initial={{ opacity: 0, y: -14, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.97 }}
              transition={t}
              style={{ top: 'calc(100% + 10px)', transformOrigin: 'top center' }}
              className="glass lg-panel lg-panel-dark glass-pop absolute inset-x-0 z-40 rounded-2xl p-2.5"
            >
              <div className="flex items-center gap-3">
                <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-white/[0.18] bg-black/20">
                  <img src={image.dataUrl} alt="待搜索图片预览" className="h-full w-full object-cover" />
                  <span className="absolute bottom-0 right-0 rounded-tl-md bg-black/55 px-1 py-0.5 text-[8px] uppercase tracking-[0.08em] text-[rgb(var(--lg-fg-rgb)/0.75)]">
                    {image.type.split('/')[1] || 'img'}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-medium text-[rgb(var(--lg-fg-rgb)/0.9)]">
                    {multi
                      ? multiAiTargets.length > 0
                        ? `图片已就位，回车同时发给 ${multiAiTargets.length} 个 AI`
                        : '图片已就位；先勾选一个 AI 站点'
                      : engine.kind === 'image'
                        ? `图片已就位，将用 ${engine.name} 以图搜图`
                        : `图片已就位，回车送给 ${imageTargetName}`}
                  </p>
                  <p className="mt-0.5 truncate text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.55)]">
                    {image.width}×{image.height} · {(image.bytes / 1024).toFixed(0)} KB ·{' '}
                    {multi
                      ? '各开一个新会话，只在本机中转'
                      : engine.kind === 'image'
                        ? '上传到对应搜索引擎'
                        : '新开会话，只在本机中转'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setImage(null);
                    inputRef.current?.focus();
                  }}
                  aria-label="移除待搜索图片"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[12px] text-[rgb(var(--lg-fg-rgb)/0.6)] transition-colors duration-300 hover:bg-white/[0.12] hover:text-[rgb(var(--lg-fg-rgb))]"
                >
                  ×
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 引擎菜单：单站切换 + 多站同搜共用一个液态玻璃浮层 */}
        <AnimatePresence>
          {expanded && engineOpen && (
            <motion.div
              initial={{ opacity: 0, y: -16, scaleX: 0.98, scaleY: 0.9 }}
              animate={{ opacity: 1, y: 0, scaleX: 1, scaleY: 1 }}
              exit={{ opacity: 0, y: -12, scaleX: 0.98, scaleY: 0.94 }}
              transition={t}
              style={{ top: panelTop, transformOrigin: 'top left', maxHeight: 'min(440px, calc(100vh - 150px))' }}
              role="dialog"
              aria-label="搜索引擎与多站同搜"
              data-engine-menu="true"
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  setEngineOpen(false);
                  inputRef.current?.focus();
                  return;
                }
                if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Tab' && event.key !== 'Enter') return;
                const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([disabled])')];
                const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  const next = event.key === 'ArrowDown' ? (index + 1) % buttons.length : (index <= 0 ? buttons.length - 1 : index - 1);
                  buttons[next]?.focus();
                  return;
                }
                // Tab / Enter 到边界时回到搜索框，避免焦点跑出搜索区
                if (event.key === 'Tab' && ((event.shiftKey && index <= 0) || (!event.shiftKey && index === buttons.length - 1))) {
                  event.preventDefault();
                  inputRef.current?.focus();
                } else if (event.key === 'Enter' && index >= 0) {
                  event.preventDefault();
                  buttons[index].click();
                }
              }}
              className="glass lg-panel lg-panel-glass glass-pop absolute left-0 z-50 flex w-[min(380px,86vw)] flex-col rounded-2xl p-1.5"
            >
              <div
                role="group"
                aria-label="搜索模式"
                className="mb-1 grid shrink-0 grid-cols-2 gap-0.5 rounded-xl border border-white/[0.08] bg-black/15 p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={!multi}
                  onClick={() => setSearch({ multi: false })}
                  className={cx(
                    'rounded-[9px] px-2 py-1.5 text-[11px] transition-colors duration-300',
                    !multi
                      ? 'bg-white/[0.14] text-[rgb(var(--lg-fg-rgb))] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                      : 'text-[rgb(var(--lg-fg-rgb)/0.55)] hover:bg-white/[0.06] hover:text-[rgb(var(--lg-fg-rgb)/0.8)]',
                  )}
                >
                  单站
                </button>
                <button
                  type="button"
                  aria-pressed={multi}
                  onClick={enableMulti}
                  className={cx(
                    'rounded-[9px] px-2 py-1.5 text-[11px] transition-colors duration-300',
                    multi
                      ? 'bg-[#E4B863]/[0.2] text-[#F3DCA8] shadow-[inset_0_1px_0_rgba(243,220,168,0.22)]'
                      : 'text-[rgb(var(--lg-fg-rgb)/0.55)] hover:bg-white/[0.06] hover:text-[rgb(var(--lg-fg-rgb)/0.8)]',
                  )}
                >
                  多站同搜
                </button>
              </div>

              <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto" data-engine-scroll="true">
                {[...engineGroups]
                  .filter((group) => !multi || group.title !== '以图搜图')
                  .sort((a, b) => Number(b.title.includes('AI')) - Number(a.title.includes('AI')))
                  .map((group) =>
                    group.items.length > 0 ? (
                      <div key={group.title} role="group" aria-label={group.title} data-engine-group={group.title}>
                        <p className="sticky top-0 z-10 bg-transparent px-2.5 pb-1 pt-2 text-[9.5px] tracking-[0.16em] text-[rgb(var(--lg-fg-rgb)/0.5)]">
                          {group.title}
                        </p>
                        <div className="grid grid-cols-2 gap-0.5">
                          {group.items.map((item) => {
                            const selected = multi
                              ? multiEngineIds.includes(item.id)
                              : item.id === engine.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                aria-pressed={selected}
                                onClick={() =>
                                  multi ? toggleMultiEngine(item) : chooseSingleEngine(item)
                                }
                                className={cx(
                                  'flex min-w-0 items-center gap-1.5 rounded-xl px-2 py-1.5 text-left text-[12px] transition-colors duration-300',
                                  selected
                                    ? 'bg-white/[0.16] text-[rgb(var(--lg-fg-rgb))]'
                                    : 'text-[rgb(var(--lg-fg-rgb)/0.75)] hover:bg-white/[0.1]',
                                )}
                              >
                                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-white/[0.12] bg-white/[0.08]">
                                  <EngineIcon engine={item} size={14} />
                                </span>
                                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                                {item.kind === 'ai' && (
                                  <span className="shrink-0 rounded-full border border-[#E4B863]/[0.28] px-1 py-0.5 text-[8px] tracking-[0.04em] text-[#F3DCA8]/[0.85]">
                                    AI
                                  </span>
                                )}
                                {item.kind === 'image' && (
                                  <span className="shrink-0 rounded-full border border-white/[0.18] px-1 py-0.5 text-[8px] tracking-[0.04em] text-[rgb(var(--lg-fg-rgb)/0.65)]">
                                    图
                                  </span>
                                )}
                                {multi ? (
                                  <span
                                    className={cx(
                                      'grid h-[15px] w-[15px] shrink-0 place-items-center rounded-full border transition-colors duration-300',
                                      selected
                                        ? 'border-[#E4B863]/[0.7] bg-[#E4B863] text-[#1B160C]'
                                        : 'border-white/[0.2] bg-white/[0.04]',
                                    )}
                                    aria-hidden="true"
                                  >
                                    {selected && (
                                      <svg width="8" height="8" viewBox="0 0 12 12" fill="none">
                                        <path d="m2.4 6.2 2.2 2.2 5-5.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                                      </svg>
                                    )}
                                  </span>
                                ) : (
                                  item.id === engine.id && <span className="shrink-0 text-[8.5px] text-[#F3DCA8]">当前</span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null,
                  )}
              </div>

              <div className="mt-1 shrink-0 border-t border-white/[0.1] px-1 pb-0.5 pt-2">
                {engineTotal > 8 && (
                  <p data-engine-more="true" className="mb-1 text-[10px] text-[rgb(var(--lg-fg-rgb)/0.5)]">
                    {tr('search.moreEngines', { count: engineTotal })}
                  </p>
                )}
                {multi ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.6)]">
                      已选 {multiCount}/{MULTI_SEARCH_LIMIT} · 回车并发
                    </span>
                    <button
                      type="button"
                      onClick={() => setEngineOpen(false)}
                      className="shrink-0 rounded-full border border-[#E4B863]/[0.32] bg-[#E4B863]/[0.14] px-2.5 py-1 text-[10.5px] text-[#F3DCA8] transition-colors duration-300 hover:bg-[#E4B863]/[0.24]"
                    >
                      完成
                    </button>
                  </div>
                ) : (
                  <p className="text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.55)]">
                    多站同搜：一次把问题发给多个 AI / 搜索引擎
                  </p>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 联想面板：只读本地历史，不发任何网络请求 */}
        <AnimatePresence>
          {panelOpen && (
            <motion.div
              id="lg-suggest"
              initial={{ opacity: 0, y: -18, scaleX: 0.985, scaleY: 0.9 }}
              animate={{ opacity: 1, y: 0, scaleX: 1, scaleY: 1 }}
              exit={{ opacity: 0, y: -12, scaleX: 0.985, scaleY: 0.94 }}
              transition={t}
              style={{ top: panelTop, transformOrigin: 'top center' }}
              className="glass lg-panel lg-panel-dark glass-pop absolute inset-x-0 z-40 overflow-hidden rounded-2xl p-1.5"
            >
              <div className="no-scrollbar max-h-[284px] overflow-y-auto">
                {matches.length > 0 ? (
                  <ul role="listbox" aria-label="搜索历史" className="m-0 list-none p-0">
                    {matches.map((entry: HistoryEntry, index) => (
                      <li key={entry.id} role="option" aria-selected={index === activeIndex} id={`lg-suggest-${index}`}>
                        <div
                          className={cx(
                            'group flex items-center gap-2 rounded-xl px-2 py-1.5 transition-colors duration-300',
                            index === activeIndex ? 'bg-white/[0.16]' : 'hover:bg-white/[0.1]',
                          )}
                        >
                          <button
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => {
                              setQuery(entry.text);
                              if (!historyAutoSearch) {
                                // N11：默认只填入输入框，不提交、不打开站点
                                setEngineOpen(false);
                                setActiveIndex(-1);
                                window.setTimeout(() => inputRef.current?.focus(), 40);
                                return;
                              }
                              if (multi) {
                                // 多站点模式下只对当前默认站点提交一次，不跟随历史里的站点/引擎
                                void submit(entry.text, entry.image, undefined, engineId, true);
                              } else {
                                void submit(entry.text, entry.image, entry.target, entry.engineId);
                              }
                            }}
                            className="flex min-w-0 flex-1 items-center gap-2.5 py-1 text-left text-[13px] text-[rgb(var(--lg-fg-rgb)/0.8)]"
                          >
                            {entry.image ? (
                              <img
                                src={entry.image.dataUrl}
                                alt=""
                                className="h-8 w-8 shrink-0 rounded-lg border border-white/[0.16] object-cover"
                              />
                            ) : (
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0 opacity-55">
                                <circle cx="12" cy="12" r="8.4" stroke="currentColor" strokeWidth="1.4" />
                                <path d="M12 7.6v4.8l3.2 2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                              </svg>
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate">{entry.text}</span>
                              {entry.image && (
                                <span className="mt-0.5 block text-[9.5px] tracking-[0.04em] text-[rgb(var(--lg-fg-rgb)/0.5)]">
                                  图片快照 ·{' '}
                                  {entry.target
                                    ? aiTargetName(entry.target)
                                    : entry.engineId
                                      ? getEngine(entry.engineId, customEngines).name
                                      : '图片'}
                                </span>
                              )}
                            </span>
                          </button>
                          <button
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => void archiveHistory(entry.id)}
                            aria-label={`归档历史记录 ${entry.text}`}
                            title="归档（在设置里可彻底删除）"
                            className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[rgb(var(--lg-fg-rgb)/0.6)] opacity-0 transition-opacity duration-300 hover:bg-white/[0.12] hover:text-[rgb(var(--lg-fg-rgb))] group-hover:opacity-100 focus-visible:opacity-100"
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <path d="M4 7.5h16M6 7.5v11.5h12V7.5M9 4.5h6l1.5 3h-9z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                              <path d="M9.5 12.5h5M12 10v5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" transform="rotate(90 12 12.5)" />
                            </svg>
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : query.trim() ? (
                  <div role="listbox" aria-label="搜索建议" data-direct-search="true">
                    <button
                      type="button"
                      role="option"
                      aria-selected="false"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => void submit(query.trim(), null, undefined, undefined)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] text-[rgb(var(--lg-fg-rgb)/0.85)] transition-colors duration-300 hover:bg-white/[0.1]"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0 opacity-65">
                        <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.5" />
                        <path d="m16 16 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                      </svg>
                      <span className="min-w-0 flex-1 truncate">{tr('search.directSearch', { query: query.trim() })}</span>
                      <span className="shrink-0 text-[10px] text-[rgb(var(--lg-fg-rgb)/0.45)]">Enter</span>
                    </button>
                  </div>
                ) : (
                  <p className="px-3 py-3 text-[12.5px] text-[rgb(var(--lg-fg-rgb)/0.55)]">
                    {archivedCount > 0
                      ? '当前历史已全部归档，可在设置页查看或删除'
                      : '还没有搜索历史；输入关键词后回车'}
                  </p>
                )}
              </div>

              <div className="mt-1 flex items-center justify-between gap-2 border-t border-white/[0.1] px-2.5 pb-1 pt-2">
                <span className="flex min-w-0 items-center gap-1.5 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.6)]">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
                    <rect x="4.6" y="10.4" width="14.8" height="9.2" rx="2" stroke="currentColor" strokeWidth="1.5" />
                    <path d="M8.2 10.4V7.6a3.8 3.8 0 0 1 7.6 0v2.8" stroke="currentColor" strokeWidth="1.5" />
                  </svg>
                  <span className="truncate">本地加密 · 不上传{archivedCount > 0 ? ` · 已归档 ${archivedCount} 条` : ''}</span>
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  {activeHistory.length > 0 && (
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        void archiveAllHistory();
                        pushToast({ title: '已归档全部历史，可在设置页管理', tone: 'info' });
                      }}
                      className="rounded-full px-2 py-1 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.55)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]"
                    >
                      归档全部
                    </button>
                  )}
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={collapse}
                    className="rounded-full px-2 py-1 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.55)] transition-colors duration-300 hover:bg-white/[0.1] hover:text-[rgb(var(--lg-fg-rgb))]"
                  >
                    收起
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 拖拽覆盖层只在拖动文件时出现 */}
      <AnimatePresence>
        {dragging && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={t}
            className="pointer-events-none fixed inset-0 z-[70] grid place-items-center bg-[#04070E]/45"
            aria-hidden="true"
          >
            <motion.div
              initial={{ scale: 0.94, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 8 }}
              transition={t}
              className="glass rounded-3xl border-dashed px-10 py-8 text-center"
              style={{ borderStyle: 'dashed', borderColor: 'rgba(243,220,168,0.45)' }}
            >
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="mx-auto text-[#F3DCA8]">
                <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="8.2" cy="9.2" r="1.5" fill="currentColor" />
                <path d="m4.8 17.4 4.8-4.8 3.4 3.2 2.8-2.4 4.4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <p className="mt-3 text-[14px] font-medium tracking-[0.04em] text-[rgb(var(--lg-fg-rgb)/0.9)]">松手，把图片放进搜索栏</p>
              <p className="mt-1 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.55)]">PNG / JPG / WebP / GIF · 本地压缩</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {imageGrant && (
        <div
          data-image-grant="true"
          className="absolute left-1/2 top-full z-40 mt-1 flex max-w-[min(92vw,640px)] -translate-x-1/2 items-center gap-2 rounded-2xl border border-[#E4B863]/[0.35] bg-[#0A111F]/[0.92] px-3 py-2 text-[11px] text-white/80 shadow-[0_12px_32px_rgba(3,7,18,0.45)] backdrop-blur-xl"
        >
          <span className="min-w-0 flex-1">
            <strong className="mr-1 font-medium text-[#F3DCA8]">{tr('search.imageTitle')}</strong>
            <span className="text-white/65">{tr('search.imageBody', { site: imageGrant.siteName })}</span>
          </span>
          <GrantButton
            origins={imageGrant.origins}
            compact
            label={tr('search.imageGrant', { site: imageGrant.siteName })}
            onGranted={() => setImageGrant(null)}
          />
          <button
            type="button"
            aria-label={tr('common.cancel')}
            onClick={() => setImageGrant(null)}
            className="shrink-0 px-1 text-white/45 hover:text-white/80"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}

