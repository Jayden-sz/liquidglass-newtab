import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore, type AppSettings } from '../store/useAppStore';
import { useT } from '../i18n/useT';
import { useConfirm } from './ConfirmDialog';
import { WIDGETS } from '../widgets/registry';
import { benchmarkLocalSearch, buildLocalIndex, loadLocalIndex, searchLocalDocs, type LocalDoc, type LocalIndexCounts } from '../lib/localIndex';
import { BANG_SHORTCUTS, exportSearchAdapters, parseSearchAdapters } from '../lib/searchAdapters';
import { BYOK_DEFAULT_ENDPOINT, BYOK_DEFAULT_MODEL, buildContextMessages, clearByokKey, decodeByokError, getStoredByokKey, redactSensitive, storeByokKey, streamByokChat, testByokConnection, type ByokAction } from '../lib/byok';
import { createDataPackage, createSnapshot, findOrphanVideoIds, gcOrphanVideoAssets, listSnapshots, parseDataPackage, readStorageQuota, restoreSnapshot, serializeDataPackage, type DataPackage, type DataSnapshot, type StorageQuota } from '../lib/dataPackage';
import { cardContractV2, parseLocalCardPack, renderDeclarativeCard, summarizeWidgetHealth, type LocalCardPack } from '../lib/cardPlatform';
import { formatBytes } from '../lib/image';
import { getCurrentVersion } from '../lib/updates';

function downloadText(filename: string, text: string, type = 'application/json') {
  try {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
  } catch {
    // 下载失败时不影响设置面板
  }
}

const btn = 'rounded-full border border-white/[0.14] bg-white/[0.06] px-3 py-1.5 text-[11.5px] text-[rgb(var(--lg-fg-rgb)/0.82)] transition-colors hover:bg-white/[0.12] disabled:opacity-40';
const inputCls = 'w-full rounded-xl border border-white/[0.12] bg-black/20 px-3 py-2 text-[12px] text-[rgb(var(--lg-fg-rgb))] outline-none placeholder:text-[rgb(var(--lg-fg-rgb)/0.4)] focus:border-[#E4B863]/50';

/* ---------------- §4.1 Local index + bangs + adapters ---------------- */
export function LocalSearchW5Panel() {
  const tr = useT();
  const customEngines = useAppStore((state) => state.search.customEngines);
  const setSearch = useAppStore((state) => state.setSearch);
  const pushToast = useAppStore((state) => state.pushToast);
  const [busy, setBusy] = useState(false);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [counts, setCounts] = useState<LocalIndexCounts | null>(null);
  const [bench, setBench] = useState<{ docs: number; p95Ms: number } | null>(null);
  const [docs, setDocs] = useState<LocalDoc[]>([]);
  const [preview, setPreview] = useState('');
  const [adapterText, setAdapterText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    void loadLocalIndex().then((loaded) => {
      if (alive) setDocs(loaded);
    });
    return () => {
      alive = false;
    };
  }, []);

  const build = async () => {
    setBusy(true);
    try {
      const settingDocs = [
        { id: 'appearance', title: tr('w5.settingsAppearance') },
        { id: 'search', title: tr('w5.settingsSearch') },
        { id: 'cards', title: tr('w5.settingsCards') },
        { id: 'data', title: tr('w5.settingsData') },
      ];
      const result = await buildLocalIndex({
        cards: WIDGETS.map((item) => ({ id: item.id, title: item.label })),
        settings: settingDocs,
      });
      setDocs(result.docs);
      setCounts(result.counts);
      setPersisted(result.persisted);
      setBench(benchmarkLocalSearch(result.docs));
      pushToast({ title: tr('w5.localIndexBuilt'), tone: 'ok' });
    } catch {
      pushToast({ title: tr('w5.localIndexFailed'), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const hits = useMemo(() => (preview.trim() ? searchLocalDocs(preview, docs, 6) : []), [preview, docs]);
  const totalDocs = docs.length || (counts ? counts.bookmark + counts.card + counts.setting + counts.tab + counts.topSite : 0);
  const mergeAdapters = () => {
    const parsed = parseSearchAdapters(adapterText);
    if (parsed.error) {
      pushToast({ title: tr('w5.adaptersInvalid'), detail: parsed.error, tone: 'error' });
      return;
    }
    const map = new Map(customEngines.map((engine) => [engine.id, engine]));
    parsed.engines.forEach((engine) => map.set(engine.id, engine));
    setSearch({ customEngines: [...map.values()] });
    pushToast({ title: tr('w5.adaptersImported', { count: parsed.engines.length }), tone: 'ok' });
  };

  return (
    <div className="space-y-2.5" data-w5="local-search">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" data-w5-local-build="true" className={btn} disabled={busy} onClick={() => void build()}>
          {busy ? tr('w5.localIndexBuilding') : tr('w5.localIndexBuild')}
        </button>
        <button type="button" data-w5-adapters-export="true" className={btn} onClick={() => downloadText('liquidglass-search-adapters.json', exportSearchAdapters(customEngines))}>
          {tr('w5.adaptersExport')}
        </button>
        <button type="button" data-w5-adapters-import="true" className={btn} onClick={() => fileRef.current?.click()}>
          {tr('w5.adaptersImport')}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            void file.text().then((text) => setAdapterText(text.slice(0, 20000)));
          }}
        />
      </div>
      <p className="text-[11px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.62)]">
        {tr('w5.localIndexStats', { docs: totalDocs, p95: bench ? bench.p95Ms.toFixed(2) : '-' })}
        {persisted === false ? ` · ${tr('w5.localIndexMemoryOnly')}` : ''}
      </p>
      <div className="rounded-xl border border-white/[0.1] bg-white/[0.04] p-2.5">
        <input
          value={preview}
          onChange={(event) => setPreview(event.target.value)}
          className={inputCls}
          placeholder={tr('w5.localSearchPlaceholder')}
          aria-label={tr('w5.localSearchPlaceholder')}
        />
        {preview.trim() && (
          <ul className="mt-2 space-y-1">
            {hits.length === 0 ? (
              <li className="text-[11px] text-[rgb(var(--lg-fg-rgb)/0.5)]">{tr('w5.localSearchEmpty')}</li>
            ) : (
              hits.map((hit) => (
                <li key={hit.doc.id} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="min-w-0 truncate text-[rgb(var(--lg-fg-rgb)/0.85)]">{hit.doc.title}</span>
                  <span className="shrink-0 text-[9.5px] text-[rgb(var(--lg-fg-rgb)/0.45)]">{hit.doc.type}</span>
                </li>
              ))
            )}
          </ul>
        )}
      </div>
      <div className="text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.55)]">
        {tr('w5.bangsHint', { bangs: BANG_SHORTCUTS.map((item) => `!${item.bang}`).join(' / ') })}
      </div>
      {adapterText && (
        <div className="space-y-1.5 rounded-xl border border-[#E4B863]/25 bg-[#E4B863]/[0.06] p-2.5">
          <p className="text-[11px] text-[#F3DCA8]">{tr('w5.adaptersPreview', { size: adapterText.length })}</p>
          <div className="flex gap-1.5">
            <button type="button" className={btn} onClick={mergeAdapters}>{tr('w5.adaptersMerge')}</button>
            <button type="button" className={btn} onClick={() => setAdapterText('')}>{tr('common.cancel')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- §4.1 / §4.2 BYOK text + voice ---------------- */
export function ByokW5Panel() {
  const tr = useT();
  const search = useAppStore((state) => state.search);
  const setSearch = useAppStore((state) => state.setSearch);
  const pushToast = useAppStore((state) => state.pushToast);
  const locale = useAppStore((state) => state.locale);
  const [key, setKey] = useState(() => getStoredByokKey(search.byokRemember));
  const [testing, setTesting] = useState(false);
  const [sending, setSending] = useState(false);
  const [action, setAction] = useState<ByokAction>('summarize');
  const [content, setContent] = useState('');
  const [output, setOutput] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const config = useMemo(
    () => ({
      endpoint: search.byokEndpoint || BYOK_DEFAULT_ENDPOINT,
      model: search.byokModel || BYOK_DEFAULT_MODEL,
      apiKey: key,
      rememberKey: search.byokRemember,
    }),
    [search.byokEndpoint, search.byokModel, search.byokRemember, key],
  );
  const redacted = useMemo(() => redactSensitive(content), [content]);
  const actualLocale = locale === 'zh-CN' || locale === 'en-US' ? locale : typeof navigator !== 'undefined' && navigator.language.startsWith('en') ? 'en-US' : 'zh-CN';

  const saveKey = (value: string) => {
    setKey(value);
    storeByokKey(value, search.byokRemember);
  };
  const toggleRemember = () => {
    const next = !search.byokRemember;
    setSearch({ byokRemember: next });
    storeByokKey(key, next);
  };
  const runTest = async () => {
    if (testing) return;
    setTesting(true);
    try {
      const reply = await testByokConnection(config);
      pushToast({ title: tr('w5.byokTestOk'), detail: reply, tone: 'ok' });
    } catch (error) {
      pushToast({ title: tr('w5.byokTestFailed'), detail: decodeByokError(error, actualLocale), tone: 'error' });
    } finally {
      setTesting(false);
    }
  };
  const send = async () => {
    if (sending) return;
    const text = redacted.text.trim();
    if (!text) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSending(true);
    setOutput('');
    try {
      await streamByokChat(config, buildContextMessages(action, text, actualLocale), (chunk) => {
        if (chunk.content) setOutput((prev) => prev + chunk.content);
      }, controller.signal);
    } catch (error) {
      pushToast({ title: decodeByokError(error, actualLocale), tone: 'error' });
    } finally {
      setSending(false);
      abortRef.current = null;
    }
  };

  return (
    <div className="space-y-2.5" data-w5="byok">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="space-y-1 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.65)]">
          <span>{tr('w5.byokEndpoint')}</span>
          <input value={search.byokEndpoint} onChange={(event) => setSearch({ byokEndpoint: event.target.value })} className={inputCls} placeholder={BYOK_DEFAULT_ENDPOINT} />
        </label>
        <label className="space-y-1 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.65)]">
          <span>{tr('w5.byokModel')}</span>
          <input value={search.byokModel} onChange={(event) => setSearch({ byokModel: event.target.value })} className={inputCls} placeholder={BYOK_DEFAULT_MODEL} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          type="password"
          value={key}
          onChange={(event) => saveKey(event.target.value)}
          className={`${inputCls} min-w-[180px] flex-1`}
          placeholder={tr('w5.byokKeyPlaceholder')}
          aria-label={tr('w5.byokKeyPlaceholder')}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="button" className={btn} aria-pressed={search.byokRemember} onClick={toggleRemember}>
          {search.byokRemember ? tr('w5.byokRememberOn') : tr('w5.byokRememberOff')}
        </button>
        <button type="button" className={btn} disabled={testing} onClick={() => void runTest()}>
          {testing ? tr('w5.byokTesting') : tr('w5.byokTest')}
        </button>
        <button type="button" className={btn} onClick={() => { clearByokKey(); setKey(''); setSearch({ byokRemember: false }); }}>
          {tr('w5.byokForget')}
        </button>
      </div>
      <p className="text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.55)]">{tr('w5.byokKeyHint')}</p>

      <div className="rounded-xl border border-white/[0.1] bg-white/[0.04] p-2.5">
        <p className="mb-1.5 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.7)]">{tr('w5.byokActions')}</p>
        <div className="flex flex-wrap gap-1.5">
          {(['summarize', 'translate', 'explain', 'extractTodos'] as ByokAction[]).map((id) => (
            <button key={id} type="button" aria-pressed={action === id} className={`${btn} ${action === id ? 'border-[#E4B863]/50 bg-[#E4B863]/15 text-[#F3DCA8]' : ''}`} onClick={() => setAction(id)}>
              {tr(`w5.byokAction.${id}` as 'w5.byokAction.summarize')}
            </button>
          ))}
        </div>
        <textarea
          value={content}
          onChange={(event) => setContent(event.target.value.slice(0, 12000))}
          rows={4}
          className={`${inputCls} mt-2 resize-y`}
          placeholder={tr('w5.byokInputPlaceholder')}
          aria-label={tr('w5.byokInputPlaceholder')}
        />
        <p className="mt-1.5 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.58)]">
          {tr('w5.byokPreview')}
          {redacted.redacted.length > 0 ? ` · ${tr('w5.byokRedacted', { kinds: redacted.redacted.join(', ') })}` : ` · ${tr('w5.byokNoRedaction')}`}
        </p>
        {redacted.redacted.length > 0 && (
          <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap rounded-lg border border-white/[0.08] bg-black/20 p-2 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.7)]">{redacted.text}</pre>
        )}
        <div className="mt-2 flex gap-1.5">
          <button type="button" data-w5-byok-send="true" className={btn} disabled={sending || !redacted.text.trim()} onClick={() => void send()}>
            {sending ? tr('w5.byokSending') : tr('w5.byokSend')}
          </button>
          {sending && <button type="button" className={btn} onClick={() => abortRef.current?.abort()}>{tr('w5.byokCancel')}</button>}
        </div>
        {output && (
          <div className="mt-2 rounded-lg border border-white/[0.1] bg-black/25 p-2">
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap text-[11.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.88)]">{output}</pre>
            <button type="button" className={`${btn} mt-1.5`} onClick={() => void navigator.clipboard?.writeText(output).then(() => pushToast({ title: tr('w5.copied'), tone: 'info' }))}>
              {tr('w5.copy')}
            </button>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-white/[0.1] bg-white/[0.04] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11.5px] text-[rgb(var(--lg-fg-rgb)/0.82)]">{tr('w5.voiceEnable')}</p>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.55)]">{tr('w5.voiceDisclaimer')}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={search.voiceEnabled}
            aria-label={tr('w5.voiceEnable')}
            onClick={() => setSearch({ voiceEnabled: !search.voiceEnabled })}
            className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors ${search.voiceEnabled ? 'border-[#E4B863]/60 bg-[#E4B863]/35' : 'border-white/[0.16] bg-white/[0.08]'}`}
          >
            <span className={`absolute top-[2px] h-3.5 w-3.5 rounded-full bg-white transition-all ${search.voiceEnabled ? 'left-[18px]' : 'left-[2px]'}`} />
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- §4.3 Data package / snapshots / quota / GC ---------------- */
export function DataW5Panel() {
  const tr = useT();
  const { ask } = useConfirm();
  const pushToast = useAppStore((state) => state.pushToast);
  const restoreDataSettings = useAppStore((state) => state.restoreDataSettings);
  const [includeAssets, setIncludeAssets] = useState(true);
  const [pkg, setPkg] = useState<DataPackage | null>(null);
  const [error, setError] = useState('');
  const [snapshots, setSnapshots] = useState<DataSnapshot[]>([]);
  const [quota, setQuota] = useState<StorageQuota | null>(null);
  const [orphans, setOrphans] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = async () => {
    setSnapshots(await listSnapshots());
    setQuota(await readStorageQuota());
    setOrphans((await findOrphanVideoIds(useAppStore.getState() as unknown as AppSettings)).length);
  };
  useEffect(() => {
    void refresh();
  }, []);

  const currentState = () => useAppStore.getState() as unknown as AppSettings;
  const doExport = async () => {
    setBusy(true);
    try {
      const created = await createDataPackage(currentState(), { includeAssets, appVersion: getCurrentVersion() });
      setPkg(null);
      downloadText(`liquidglass-backup-v${created.manifest.formatVersion}-${new Date().toISOString().slice(0, 10)}.json`, await serializeDataPackage(created));
      pushToast({ title: tr('w5.dataExported'), tone: 'ok' });
    } finally {
      setBusy(false);
    }
  };
  const pickImport = async (file: File) => {
    setError('');
    const result = await parseDataPackage(await file.text());
    if (!result.pkg) {
      setPkg(null);
      setError(result.error || 'invalid-json');
      return;
    }
    setPkg(result.pkg);
  };
  const applyImport = async (mode: 'merge' | 'replace') => {
    if (!pkg) return;
    const confirmed = await ask({
      title: mode === 'replace' ? tr('w5.dataReplaceConfirm') : tr('w5.dataMergeConfirm'),
      description: tr('w5.dataImportDesc', { notes: pkg.manifest.counts.notes, todos: pkg.manifest.counts.todos }),
      confirmLabel: mode === 'replace' ? tr('w5.dataReplace') : tr('w5.dataMerge'),
      tone: mode === 'replace' ? 'danger' : 'caution',
    });
    if (!confirmed) return;
    await createSnapshot(currentState(), `before-import-${mode}`);
    restoreDataSettings(pkg.settings, mode);
    setPkg(null);
    void refresh();
    pushToast({ title: tr('w5.dataImported'), tone: 'ok' });
  };
  const applySnapshot = async (snap: DataSnapshot) => {
    const confirmed = await ask({
      title: tr('w5.snapshotRestoreConfirm'),
      description: tr('w5.snapshotRestoreDesc', { time: new Date(snap.at).toLocaleString() }),
      confirmLabel: tr('w5.snapshotRestore'),
      tone: 'danger',
    });
    if (!confirmed) return;
    const found = await restoreSnapshot(snap.id);
    if (!found) return;
    await createSnapshot(currentState(), 'before-restore');
    restoreDataSettings(found.settings, 'replace');
    void refresh();
    pushToast({ title: tr('w5.snapshotRestored'), tone: 'ok' });
  };
  const runGc = async () => {
    if (orphans === 0) return;
    const confirmed = await ask({
      title: tr('w5.gcConfirm', { count: orphans }),
      description: tr('w5.gcDesc'),
      confirmLabel: tr('w5.gcRun'),
      tone: 'danger',
    });
    if (!confirmed) return;
    const removed = await gcOrphanVideoAssets(currentState());
    await refresh();
    pushToast({ title: tr('w5.gcDone', { count: removed }), tone: 'ok' });
  };

  return (
    <div className="space-y-2.5" data-w5="data-package">
      <div className="flex flex-wrap items-center gap-1.5">
        <label className="flex items-center gap-1.5 text-[11px] text-[rgb(var(--lg-fg-rgb)/0.68)]">
          <input type="checkbox" checked={includeAssets} onChange={(event) => setIncludeAssets(event.target.checked)} />
          {tr('w5.dataIncludeAssets')}
        </label>
        <button type="button" data-w5-data-export="true" className={btn} disabled={busy} onClick={() => void doExport()}>{tr('w5.dataExport')}</button>
        <button type="button" data-w5-data-import="true" className={btn} onClick={() => fileRef.current?.click()}>{tr('w5.dataImport')}</button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void pickImport(file);
          }}
        />
      </div>
      <p className="text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.55)]">{tr('w5.dataHint')}</p>
      {error && <p className="rounded-lg border border-[#FF453A]/30 bg-[#FF453A]/[0.08] px-2.5 py-2 text-[11px] text-[#FFB4AE]">{tr('w5.dataImportError', { error })}</p>}
      {pkg && (
        <div className="space-y-1.5 rounded-xl border border-[#E4B863]/25 bg-[#E4B863]/[0.06] p-2.5 text-[11px]">
          <p className="text-[#F3DCA8]">{tr('w5.dataPreview', { version: pkg.manifest.formatVersion, widgets: pkg.manifest.counts.widgets, notes: pkg.manifest.counts.notes })}</p>
          <p className="break-all text-[10px] text-[rgb(var(--lg-fg-rgb)/0.55)]">SHA-256: {pkg.manifest.checksum.slice(0, 24)}…</p>
          <div className="flex gap-1.5">
            <button type="button" className={btn} onClick={() => void applyImport('merge')}>{tr('w5.dataMerge')}</button>
            <button type="button" className={btn} onClick={() => void applyImport('replace')}>{tr('w5.dataReplace')}</button>
            <button type="button" className={btn} onClick={() => setPkg(null)}>{tr('common.cancel')}</button>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-white/[0.1] bg-white/[0.04] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-[rgb(var(--lg-fg-rgb)/0.72)]">
            {tr('w5.quotaLine', { local: formatBytes(quota?.localBytes ?? 0), used: formatBytes(quota?.usage ?? 0), quota: quota?.supported ? formatBytes(quota.quota) : '—', percent: quota?.percent ?? 0 })}
          </span>
          <button type="button" className={btn} onClick={() => void refresh()}>{tr('w5.refresh')}</button>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
          <div className="h-full rounded-full bg-[#E4B863] transition-all duration-500" style={{ width: `${Math.min(100, quota?.percent ?? 0)}%` }} />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.55)]">{tr('w5.gcOrphans', { count: orphans })}</span>
          <button type="button" className={btn} disabled={orphans === 0} onClick={() => void runGc()}>{tr('w5.gcRun')}</button>
        </div>
      </div>

      <div className="rounded-xl border border-white/[0.1] bg-white/[0.04] p-2.5">
        <p className="text-[11px] text-[rgb(var(--lg-fg-rgb)/0.72)]">{tr('w5.snapshots', { count: snapshots.length })}</p>
        {snapshots.length === 0 ? (
          <p className="mt-1 text-[10.5px] text-[rgb(var(--lg-fg-rgb)/0.5)]">{tr('w5.snapshotsEmpty')}</p>
        ) : (
          <ul className="mt-1.5 space-y-1">
            {snapshots.map((snap) => (
              <li key={snap.id} className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="min-w-0 truncate text-[rgb(var(--lg-fg-rgb)/0.7)]">{new Date(snap.at).toLocaleString()} · {snap.reason}</span>
                <button type="button" className={btn} onClick={() => void applySnapshot(snap)}>{tr('w5.snapshotRestore')}</button>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          className={`${btn} mt-1.5`}
          onClick={() => void createSnapshot(currentState(), 'manual').then(() => { void refresh(); pushToast({ title: tr('w5.snapshotCreated'), tone: 'ok' }); })}
        >
          {tr('w5.snapshotCreate')}
        </button>
      </div>
    </div>
  );
}

/* ---------------- §4.4 Card contract v2 + local pack validator + health ---------------- */
export function CardPlatformW5Panel() {
  const tr = useT();
  const pushToast = useAppStore((state) => state.pushToast);
  const widgets = useAppStore((state) => state.widgets);
  const [text, setText] = useState('');
  const [pack, setPack] = useState<LocalCardPack | null>(null);
  const [error, setError] = useState('');
  const [quotaPercent, setQuotaPercent] = useState(0);
  useEffect(() => {
    void readStorageQuota().then((q) => setQuotaPercent(q.percent));
  }, []);
  const enabled = Object.values(widgets).filter((pref) => pref?.enabled).length;
  const contracts = useMemo(() => WIDGETS.map((meta) => cardContractV2(meta)), []);
  const health = summarizeWidgetHealth({ total: WIDGETS.length, enabled, rects: [], errors: 0, slow: 0, quotaPercent });
  const validate = () => {
    const result = parseLocalCardPack(text);
    if (!result.pack) {
      setPack(null);
      setError(result.error || 'invalid');
      return;
    }
    setError('');
    setPack(result.pack);
    pushToast({ title: tr('w5.packValid', { count: result.pack.cards.length }), tone: 'ok' });
  };

  return (
    <div className="space-y-2.5" data-w5="card-platform">
      <p className="text-[11px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.65)]">
        {tr('w5.cardHealth', { total: health.total, enabled: health.enabled, contracts: contracts.length, quota: health.quotaPercent })}
      </p>
      <p className="text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.52)]">{tr('w5.cardHealthHint')}</p>
      <div className="rounded-xl border border-white/[0.1] bg-white/[0.04] p-2.5">
        <p className="text-[11px] text-[rgb(var(--lg-fg-rgb)/0.72)]">{tr('w5.packTitle')}</p>
        <p className="mt-0.5 text-[10.5px] leading-relaxed text-[rgb(var(--lg-fg-rgb)/0.5)]">{tr('w5.packHint')}</p>
        <textarea value={text} onChange={(event) => setText(event.target.value.slice(0, 20000))} rows={3} className={`${inputCls} mt-1.5 resize-y`} placeholder={tr('w5.packPlaceholder')} aria-label={tr('w5.packPlaceholder')} />
        <button type="button" className={`${btn} mt-1.5`} disabled={!text.trim()} onClick={validate}>{tr('w5.packValidate')}</button>
        {error && <p className="mt-1.5 text-[10.5px] text-[#FFB4AE]">{tr('w5.packError', { error })}</p>}
        {pack && (
          <div className="mt-2 space-y-1.5 rounded-lg border border-[#E4B863]/25 bg-[#E4B863]/[0.06] p-2">
            <p className="text-[11px] text-[#F3DCA8]">{tr('w5.packPreview', { name: pack.name, version: pack.version })}</p>
            {pack.cards.map((card) => {
              const view = renderDeclarativeCard(card);
              return (
                <div key={card.id} className="rounded-lg border border-white/[0.1] bg-black/20 p-1.5 text-[10.5px]">
                  <p className="font-medium text-[rgb(var(--lg-fg-rgb)/0.85)]">{view.title}</p>
                  {view.lines.slice(0, 3).map((line, index) => (
                    <p key={index} className="truncate text-[rgb(var(--lg-fg-rgb)/0.58)]">{line}</p>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}