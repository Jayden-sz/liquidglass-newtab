import { WIDGETS, findWidget } from '../widgets/registry';
import type { WidgetPrefs, WidgetId } from '../store/useAppStore';
import { PAGE_LIMIT, arrangeGrid, spanForSize } from './layout';

export type RecipeId = 'minimal' | 'study' | 'developer' | 'media';

export interface RecipeDef {
  id: RecipeId;
  labelKey: 'recipe.minimal' | 'recipe.study' | 'recipe.developer' | 'recipe.media';
  ids: WidgetId[];
}

export const RECIPES: RecipeDef[] = [
  {
    id: 'minimal',
    labelKey: 'recipe.minimal',
    ids: ['clock', 'weather', 'todo', 'notes', 'focus', 'progress', 'quicklaunch', 'quote'],
  },
  {
    id: 'study',
    labelKey: 'recipe.study',
    ids: [
      'clock', 'weather', 'todo', 'notes', 'focus', 'habit', 'progress', 'countdown',
      'breathe', 'calendar', 'quote', 'word', 'moon', 'sun', 'water',
    ],
  },
  {
    id: 'developer',
    labelKey: 'recipe.developer',
    ids: [
      'clock', 'weather', 'quicklaunch', 'notes', 'todo', 'focus', 'countdown', 'progress',
      'calc', 'password', 'recent', 'bookmarks', 'bilibili', 'deepseek', 'music', 'action', 'folder', 'ambient',
    ],
  },
  {
    id: 'media',
    labelKey: 'recipe.media',
    ids: [
      'clock', 'weather', 'bilibili', 'music', 'frame', 'ambient', 'quote', 'moon', 'sun',
      'notes', 'todo', 'quicklaunch', 'action', 'folder', 'bookmarks', 'recent',
    ],
  },
];

export interface RecipeDiff {
  added: number;
  removed: number;
  moved: number;
}

export function recipeById(id: RecipeId): RecipeDef {
  return RECIPES.find((item) => item.id === id) ?? RECIPES[0];
}

/** 对比当前卡片集与配方：新增 / 移除 / 移动（仍启用但页码变化或卡片集内顺序变化） */
export function diffRecipe(id: RecipeId, currentWidgets: WidgetPrefs, currentPages: Record<string, number>): RecipeDiff {
  const recipe = recipeById(id);
  const target = new Set<string>(recipe.ids);
  const currentEnabled = WIDGETS.filter((meta) => currentWidgets[meta.id]?.enabled ?? meta.defaultEnabled !== false).map((meta) => meta.id);
  const added = [...target].filter((cardId) => !currentEnabled.includes(cardId as WidgetId)).length;
  const removed = currentEnabled.filter((cardId) => !target.has(cardId)).length;
  const both = [...target].filter((cardId) => currentEnabled.includes(cardId as WidgetId));
  const targetOrder = new Map(recipe.ids.map((cardId, index) => [cardId as string, index]));
  const currentOrder = new Map(currentEnabled.map((cardId, index) => [cardId, index]));
  const moved = both.filter((cardId) => {
    const page = Math.floor((targetOrder.get(cardId) ?? 0) / PAGE_LIMIT);
    return page !== Math.floor(currentPages[cardId] ?? 0) || targetOrder.get(cardId) !== currentOrder.get(cardId);
  }).length;
  return { added, removed, moved };
}

/** 生成配方对应的完整卡片集快照（禁用其余卡片；每页 ≤15；可被 30 步历史栈整体撤销） */
export function buildRecipeSnapshot(id: RecipeId): {
  widgets: WidgetPrefs;
  pages: Record<string, number>;
  activePage: number;
} {
  const recipe = recipeById(id);
  const widgets: WidgetPrefs = {};
  WIDGETS.forEach((meta) => {
    widgets[meta.id] = { enabled: false, x: 0.5, y: 0.5 };
  });
  const pages: Record<string, number> = {};
  recipe.ids.forEach((cardId, index) => {
    const meta = findWidget(cardId);
    if (!meta) return;
    const page = Math.floor(index / PAGE_LIMIT);
    pages[cardId] = page;
    const span = spanForSize(meta.defaultW, 1410);
    widgets[cardId] = {
      enabled: true,
      x: 0.5,
      y: 0.5,
      w: meta.defaultW,
      h: meta.defaultH,
      span,
    };
  });
  const pageGroups = new Map<number, Array<{ id: string; w: number; h: number; minW: number; minH: number; maxW: number; maxH: number }>>();
  recipe.ids.forEach((cardId) => {
    const meta = findWidget(cardId);
    if (!meta) return;
    const page = pages[cardId] ?? 0;
    const list = pageGroups.get(page) ?? [];
    list.push({
      id: cardId,
      w: meta.defaultW,
      h: meta.defaultH,
      minW: meta.minW,
      minH: meta.minH,
      maxW: meta.maxWidth,
      maxH: meta.maxH,
    });
    pageGroups.set(page, list);
  });
  pageGroups.forEach((items, page) => {
    const rects = arrangeGrid(items, { w: 1346, h: 547 });
    rects.forEach((rect, index) => {
      const cardId = items[index]?.id;
      if (!cardId || !widgets[cardId]) return;
      widgets[cardId] = {
        ...widgets[cardId],
        x: (rect.x + rect.w / 2) / 1346,
        y: (rect.y + rect.h / 2) / 547,
        w: rect.w,
        h: rect.h,
        ...(rect.span ? { span: rect.span } : {}),
      };
      pages[cardId] = page;
    });
  });
  return { widgets, pages, activePage: 0 };
}