import test from 'node:test';
import assert from 'node:assert/strict';
import type { AppSettings } from '../src/store/useAppStore';
import { normalizeDeepSeekBaseUrl, fetchDeepSeekBalance } from '../src/lib/deepseek';
import {
  CUSTOM_ENGINE_LIMIT,
  customEngineFrom,
  findEngine,
  sanitizeCustomEngine,
  sanitizeCustomEngines,
} from '../src/lib/searchEngines';
import { dayLabel, kindOf, parseWeatherSnapshot, fetchWeather } from '../src/lib/weather';
import { createDataPackage, parseDataPackage, serializeDataPackage, sanitizeSettings, sha256Hex } from '../src/lib/dataPackage';
import { parseSpaceImport } from '../src/lib/spaceIO';
import { streamByokChat, validateByokEndpoint } from '../src/lib/byok';

test('DeepSeek base URL rejects unsafe endpoints before any key can be sent', async () => {
  assert.equal(normalizeDeepSeekBaseUrl('https://api.deepseek.com/'), 'https://api.deepseek.com');
  assert.equal(normalizeDeepSeekBaseUrl('https://proxy.example.com/v1/'), 'https://proxy.example.com/v1');
  assert.equal(normalizeDeepSeekBaseUrl('http://localhost:8000'), 'http://localhost:8000');
  assert.equal(normalizeDeepSeekBaseUrl('http://127.0.0.1:8000/api'), 'http://127.0.0.1:8000/api');
  assert.equal(normalizeDeepSeekBaseUrl('http://api.deepseek.com'), null);
  assert.equal(normalizeDeepSeekBaseUrl('https://user:pass@api.deepseek.com'), null);
  assert.equal(normalizeDeepSeekBaseUrl('javascript:alert(1)'), null);
  assert.equal(normalizeDeepSeekBaseUrl(''), null);

  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = (async () => {
    called = true;
    throw new Error('should not fetch');
  }) as typeof fetch;
  try {
    await assert.rejects(() => fetchDeepSeekBalance('sk-test', 'http://evil.example.com'));
    await assert.rejects(() => fetchDeepSeekBalance('   ', 'https://api.deepseek.com'));
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('custom engine sanitizer rejects invalid templates, builtin ids and invalid targets', () => {
  assert.equal(sanitizeCustomEngine({ id: 'bing', name: 'x', template: 'https://x.test/?q=%s' }), null);
  assert.equal(sanitizeCustomEngine({ id: 'c-1', name: 'x', template: 'https://x.test/no-placeholder' }), null);
  assert.equal(sanitizeCustomEngine({ id: 'c-1', name: 'x', template: '', target: 'not-a-target' }), null);
  assert.deepEqual(sanitizeCustomEngine({ id: 'c-1', name: ' 自定义 ', template: ' https://x.test/?q=%s ' }), {
    id: 'c-1',
    name: '自定义',
    template: 'https://x.test/?q=%s',
  });
  const list = sanitizeCustomEngines([
    { id: 'c-1', name: 'a', template: 'https://a.test/?q=%s' },
    { id: 'c-1', name: 'dup', template: 'https://b.test/?q=%s' },
    ...Array.from({ length: 20 }, (_, index) => ({
      id: `c-${index + 2}`,
      name: `e${index}`,
      template: `https://e${index}.test/?q=%s`,
    })),
  ]);
  assert.equal(list.length, CUSTOM_ENGINE_LIMIT);
  assert.equal(list[0].name, 'a');

  const fallbackTarget = customEngineFrom({ id: 'c-bad', name: 'bad', template: 'https://x.test/?q=%s', target: 'bogus' as never });
  assert.doesNotThrow(() => fallbackTarget.buildUrl('hello'));
  const fallbackTemplate = customEngineFrom({ id: 'c-bad2', name: 'bad', template: 'not-a-url' });
  assert.doesNotThrow(() => fallbackTemplate.buildUrl('hello'));
  assert.equal(findEngine('c-bad2', [{ id: 'c-bad2', name: 'bad', template: 'not-a-url' }])?.id, 'c-bad2');
});

test('weather snapshot parser rejects malformed cache and derives safe labels', async () => {
  assert.equal(kindOf(Number.NaN), 'cloud');
  assert.equal(dayLabel(undefined as unknown as string), '');
  assert.equal(dayLabel('not-a-date'), 'not-a-date');
  const valid = {
    temp: 21.4,
    feels: 20.8,
    humidity: 65,
    wind: 10.2,
    code: 1,
    kind: 'clear',
    label: '晴',
    place: '深圳',
    updatedAt: 1000,
    isDay: true,
    days: [{ date: '2027-01-01', code: 1, kind: 'clear', label: '晴', max: 23, min: 15, precipitation: 10 }],
  };
  const parsed = parseWeatherSnapshot(valid);
  assert.equal(parsed?.temp, 21);
  assert.equal(parsed?.days.length, 1);
  assert.equal(parseWeatherSnapshot({ ...valid, days: [{}] }), null);
  assert.equal(parseWeatherSnapshot({ ...valid, days: 'bad' }), null);
  assert.equal(parseWeatherSnapshot({ ...valid, temp: Number.NaN }), null);
  assert.equal(parseWeatherSnapshot(null), null);
  await assert.rejects(() => fetchWeather(Number.NaN, 120, 'x'));
});

test('space import drops dangerous keys and repairs non-finite background numbers', () => {
  const raw = JSON.stringify({
    schema: 'lg-space-v1',
    layout: {
      widgets: { clock: { enabled: true, x: 0.5, y: 0.5 } },
      pages: { __proto__: 3, clock: 1 },
      bg: { mode: 'image', luminance: 'NaN', dim: null },
    },
    settings: {
      quick: [{ id: 'q1', title: 'x', url: 'javascript:alert(1)' }],
      weather: { useGeo: false, city: '深圳', label: '深圳' },
    },
  });
  const parsed = parseSpaceImport(raw);
  assert.ok(parsed);
  assert.equal(Object.getPrototypeOf(parsed.layout.pages), Object.prototype);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed.layout.pages, '__proto__'), false);
  assert.equal(parsed.layout.bg.luminance, 0.16);
  assert.equal(parsed.layout.bg.dim, 0.12);
  assert.deepEqual(parsed.layout.pages, { clock: 1 });
});

test('data package checksum is deterministic, strips secrets, validates fields and rejects tampering', async () => {
  const cleaned = sanitizeSettings(
    JSON.parse('{"ok":1,"__proto__":{"polluted":true},"deepseek":{"apiKey":"secret","mode":"live"}}'),
  ) as Record<string, unknown>;
  assert.equal(Object.prototype.hasOwnProperty.call(cleaned, '__proto__'), false);
  assert.equal((cleaned as { polluted?: unknown }).polluted, undefined);
  assert.deepEqual(cleaned.deepseek, { mode: 'live' });

  const state = {
    bg: {
      images: [{ id: 'i1', name: 'wall', thumb: 'data:image/png;base64,AA==', luminance: 0.4 }],
      videos: [],
    },
    spaces: {
      work: { bg: { imageId: 'i1', videoId: null, videoName: null } },
      study: { bg: { imageId: null, videoId: null } },
      night: { bg: { imageId: null, videoId: null } },
    },
    widgets: { clock: { enabled: true } },
    notes: [],
    todo: [],
    deepseek: { apiKey: 'sk-secret', baseUrl: 'https://api.deepseek.com' },
  } as unknown as AppSettings;

  const pkg = await createDataPackage(state, { includeAssets: true, appVersion: '2.1.2' });
  assert.equal((pkg.settings.deepseek as { apiKey?: string }).apiKey, undefined);
  const text = await serializeDataPackage(pkg);
  const parsed = await parseDataPackage(text);
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.pkg?.manifest.checksum, pkg.manifest.checksum);
  assert.equal(parsed.pkg?.assets?.['image:i1'], 'data:image/png;base64,AA==');

  const tampered = JSON.parse(text) as Record<string, any>;
  tampered.settings.notes = ['tampered'];
  assert.equal((await parseDataPackage(JSON.stringify(tampered))).error, 'checksum-mismatch');

  const badAssets = JSON.parse(text) as Record<string, any>;
  badAssets.assets['image:i1'] = 42;
  assert.equal((await parseDataPackage(JSON.stringify(badAssets))).error, 'invalid-assets');

  const badVersion = JSON.parse(text) as Record<string, any>;
  badVersion.manifest.formatVersion = 99;
  assert.equal((await parseDataPackage(JSON.stringify(badVersion))).error, 'unsupported-version');

  const arraySettings = JSON.parse(text) as Record<string, any>;
  arraySettings.settings = [];
  assert.equal((await parseDataPackage(JSON.stringify(arraySettings))).error, 'missing-settings');

  // 同内容、不同顶层键顺序必须得到同一个校验和
  const reordered = JSON.stringify({ manifest: pkg.manifest, assets: pkg.assets, settings: pkg.settings });
  assert.equal((await parseDataPackage(reordered)).pkg?.manifest.checksum, pkg.manifest.checksum);
  assert.notEqual(await sha256Hex('a'), await sha256Hex('b'));

  // 旧版用 localeCompare 排序键生成的包仍可导入
  const legacyStringify = (value: unknown): string => {
    if (Array.isArray(value)) return `[${value.map((item) => legacyStringify(item)).join(',')}]`;
    if (value && typeof value === 'object') {
      const entries = Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .sort(([a], [b]) => a.localeCompare(b));
      return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${legacyStringify(item)}`).join(',')}}`;
    }
    return JSON.stringify(value) ?? 'null';
  };
  const legacyPackage = JSON.parse(text) as Record<string, any>;
  legacyPackage.manifest.checksum = await sha256Hex(
    legacyStringify({ settings: legacyPackage.settings, assets: legacyPackage.assets }),
  );
  assert.equal((await parseDataPackage(JSON.stringify(legacyPackage))).error, undefined);
});

test('BYOK endpoint rejects embedded credentials and flushes the final stream line once', async () => {
  assert.equal(validateByokEndpoint('https://user:pass@api.example.com/v1/chat'), 'invalid-credentials');
  assert.equal(validateByokEndpoint('http://api.example.com/v1/chat'), 'https-required');
  assert.equal(validateByokEndpoint('https://api.example.com/v1/chat'), null);

  const originalFetch = globalThis.fetch;
  const encoder = new TextEncoder();
  let nextBody = '';
  globalThis.fetch = (async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(nextBody));
        controller.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  }) as typeof fetch;
  try {
    nextBody =
      'data: {"choices":[{"delta":{"content":"A"}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":"B"}}]}';
    const chunks: Array<{ content: string; done: boolean }> = [];
    const full = await streamByokChat(
      { endpoint: 'https://api.example.com/v1/chat', model: 'm', apiKey: 'k', rememberKey: false },
      [{ role: 'user', content: 'hi' }],
      (chunk) => chunks.push(chunk),
    );
    assert.equal(full, 'AB');
    assert.equal(chunks.filter((chunk) => chunk.done).length, 1);
    assert.equal(chunks.map((chunk) => chunk.content).join(''), 'AB');

    nextBody =
      'data: {"choices":[{"delta":{"content":"C"}}]}\n\n' +
      'data: [DONE]\n\n';
    const chunks2: Array<{ content: string; done: boolean }> = [];
    const full2 = await streamByokChat(
      { endpoint: 'https://api.example.com/v1/chat', model: 'm', apiKey: 'k', rememberKey: false },
      [{ role: 'user', content: 'hi' }],
      (chunk) => chunks2.push(chunk),
    );
    assert.equal(full2, 'C');
    assert.equal(chunks2.filter((chunk) => chunk.done).length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
