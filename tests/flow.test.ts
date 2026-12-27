import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canvasSizeForViewport,
  clampActivePage,
  computeFlowLayout,
  isManualFlowCard,
  type FlowLayoutInput,
  type FlowWidgetMeta,
  type FlowWidgetPref,
} from '../src/lib/layout';

const meta = (id: string, overrides: Partial<FlowWidgetMeta> = {}): FlowWidgetMeta => ({
  id,
  minW: 180,
  minH: 110,
  maxW: 460,
  maxH: 900,
  defaultW: 220,
  defaultH: 150,
  defaultEnabled: true,
  ...overrides,
});

function makeInput(count: number, overrides: Partial<FlowLayoutInput> = {}): FlowLayoutInput {
  const ids: string[] = [];
  const widgets: Record<string, FlowWidgetPref> = {};
  const metas: Record<string, FlowWidgetMeta> = {};
  for (let index = 0; index < count; index += 1) {
    const id = `card${index}`;
    ids.push(id);
    widgets[id] = { enabled: true, x: 0.5, y: 0.5, w: 320, h: 150, span: 3 };
    metas[id] = meta(id);
  }
  return { ids, widgets, pages: {}, metas, canvasW: 1440, canvasH: 800, activePage: 0, ...overrides };
}

test('overflow cards spill once and stay put on repeated reflow', () => {
  const input = makeInput(17);
  const first = computeFlowLayout(input);
  const pageOf = new Map(first.entries.map((entry) => [entry.id, entry.page]));
  const countP0 = [...pageOf.values()].filter((page) => page === 0).length;
  const countP1 = [...pageOf.values()].filter((page) => page === 1).length;
  assert.equal(countP0, 15);
  assert.equal(countP1, 2);
  assert.equal(first.spilled, 2);
  assert.equal(first.spillTarget, 1);

  const nextPages = Object.fromEntries(first.entries.map((entry) => [entry.id, entry.page]));
  const nextWidgets = Object.fromEntries(first.entries.map((entry) => [entry.id, { ...input.widgets[entry.id], x: entry.x, y: entry.y, w: entry.w, h: entry.h, span: entry.span }]));
  const second = computeFlowLayout({ ...input, widgets: nextWidgets, pages: nextPages });
  assert.deepEqual(
    second.entries.map((entry) => [entry.id, entry.page]),
    first.entries.map((entry) => [entry.id, entry.page]),
  );
  assert.equal(second.spilled, 0);
});

test('manual cards are never rewritten or crossed by spill pages', () => {
  const input = makeInput(17);
  input.widgets.card0 = { enabled: true, x: 0.72, y: 0.66, w: 280, h: 140, manualSize: true, span: 3 };
  input.pages.card0 = 1;
  const result = computeFlowLayout(input);
  assert.equal(result.entries.some((entry) => entry.id === 'card0'), false);
  assert.equal(result.spilled, 1);
  // page 1 is occupied by manual card0, so spill must land on page 2
  assert.equal(result.spillTarget, 2);
  const spilled = result.entries.filter((entry) => entry.page === 2);
  assert.equal(spilled.length, 1);
});

test('isManualFlowCard detects manual position, compact size, and span cards', () => {
  const cardMeta = meta('x');
  assert.equal(isManualFlowCard(undefined, { ...cardMeta, defaultEnabled: true }), false);
  assert.equal(isManualFlowCard({ enabled: true, x: 0.5, y: 0.5 }, cardMeta), true);
  assert.equal(isManualFlowCard({ enabled: true, x: 0.5, y: 0.5, w: 240, h: 140, manualSize: true }, cardMeta), true);
  assert.equal(isManualFlowCard({ enabled: true, x: 0.5, y: 0.5, w: 150, h: 100 }, cardMeta), true);
  assert.equal(isManualFlowCard({ enabled: true, x: 0.5, y: 0.5, w: 300, h: 150 }, cardMeta), false);
  assert.equal(isManualFlowCard({ enabled: true, x: 0.5, y: 0.5, w: 300, h: 150, span: 3 }, cardMeta), false);
});

test('clampActivePage avoids getting stranded on an empty page', () => {
  assert.equal(clampActivePage(1, [0]), 0);
  assert.equal(clampActivePage(3, [0, 2, 4]), 2);
  assert.equal(clampActivePage(2, [0, 2, 4]), 2);
  assert.equal(clampActivePage(1, [3, 4]), 3);
  assert.equal(clampActivePage(5, []), 0);
  const input = makeInput(2, { activePage: 3 });
  assert.equal(computeFlowLayout(input).activePage, 0);
});

test('very narrow canvas spills oversized cards without looping', () => {
  const input = makeInput(3, { canvasW: 390, canvasH: 700 });
  const result = computeFlowLayout(input);
  assert.equal(result.entries.length, 3);
  assert.ok(result.entries.every((entry) => Number.isFinite(entry.x) && entry.w > 0));
  assert.ok(result.entries.every((entry) => entry.page >= 0 && entry.page <= 63));
});

test('canvasSizeForViewport always returns a drawable canvas size', () => {
  assert.deepEqual(canvasSizeForViewport(1346, 581), { w: 1346, h: 581 });
  assert.deepEqual(canvasSizeForViewport(0, 0), { w: 320, h: 547 });
  assert.deepEqual(canvasSizeForViewport(Number.NaN, Number.POSITIVE_INFINITY), { w: 320, h: 547 });
  assert.deepEqual(canvasSizeForViewport(410.4, 320.6), { w: 410, h: 547 });
});