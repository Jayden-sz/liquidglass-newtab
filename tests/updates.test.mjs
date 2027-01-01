import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LATEST_RELEASE_API,
  RELEASES_PAGE,
  UpdateCheckError,
  checkForUpdate,
  compareVersions,
  evaluateRelease,
  getCurrentVersion,
  normalizeVersion,
} from '../src/lib/updates.ts';

test('normalizeVersion strips v prefix and rejects garbage', () => {
  assert.equal(normalizeVersion('v2.1.0'), '2.1.0');
  assert.equal(normalizeVersion(' 2.1.0-beta.1 '), '2.1.0-beta.1');
  assert.equal(normalizeVersion('latest'), '');
  assert.equal(normalizeVersion('2.1.0; rm -rf'), '');
});

test('compareVersions follows semver ordering', () => {
  assert.equal(compareVersions('2.1.0', '2.0.9'), 1);
  assert.equal(compareVersions('2.0.10', '2.0.9'), 1);
  assert.equal(compareVersions('v2.1.0', '2.1.0'), 0);
  assert.equal(compareVersions('2.1.0-beta.2', '2.1.0-beta.10'), -1);
  assert.equal(compareVersions('2.1.0-beta.1', '2.1.0'), -1);
  assert.equal(compareVersions('2.1.0', '2.1.0-rc.1'), 1);
  assert.equal(compareVersions('2.1', '2.1.0.0'), 0);
  assert.equal(compareVersions('bad', '0.0.0'), 0);
});

test('evaluateRelease prefers dist.zip and detects newer version', () => {
  const result = evaluateRelease('2.1.0', {
    tag_name: 'v2.2.0',
    name: 'LiquidGlass NewTab v2.2.0',
    html_url: 'https://github.com/Jayden-sz/liquidglass-newtab/releases/tag/v2.2.0',
    assets: [
      { name: 'notes.txt', browser_download_url: 'https://example.com/notes.txt' },
      { name: 'dist.zip', browser_download_url: 'https://github.com/Jayden-sz/liquidglass-newtab/releases/download/v2.2.0/dist.zip' },
    ],
  });
  assert.equal(result.latest, '2.2.0');
  assert.equal(result.hasUpdate, true);
  assert.match(result.downloadUrl, /dist\.zip$/);
  assert.equal(result.releaseName, 'LiquidGlass NewTab v2.2.0');
});

test('evaluateRelease reports latest and rejects unsafe URLs', () => {
  const result = evaluateRelease('2.1.0', {
    tag_name: 'v2.1.0',
    html_url: 'javascript:alert(1)',
    assets: [{ name: 'dist.zip', browser_download_url: 'javascript:alert(1)' }],
  });
  assert.equal(result.hasUpdate, false);
  assert.equal(result.releaseUrl, RELEASES_PAGE);
  assert.equal(result.downloadUrl, RELEASES_PAGE);
  assert.throws(() => evaluateRelease('2.1.0', { tag_name: 'not-a-version' }), UpdateCheckError);
});

test('checkForUpdate handles success, rate limit, and network errors', async () => {
  let seenUrl = '';
  const okFetch = async (url) => {
    seenUrl = String(url);
    return {
      ok: true,
      status: 200,
      json: async () => ({ tag_name: 'v2.1.1', html_url: 'https://github.com/releases/v2.1.1', assets: [] }),
    };
  };
  const ok = await checkForUpdate('2.1.0', okFetch);
  assert.equal(seenUrl, LATEST_RELEASE_API);
  assert.equal(ok.latest, '2.1.1');
  assert.equal(ok.hasUpdate, true);

  await assert.rejects(
    () => checkForUpdate('2.1.0', async () => ({ ok: false, status: 403 })),
    (error) => error instanceof UpdateCheckError && error.code === 'rate_limit',
  );
  await assert.rejects(
    () => checkForUpdate('2.1.0', async () => { throw new TypeError('offline'); }),
    (error) => error instanceof UpdateCheckError && error.code === 'network',
  );
  await assert.rejects(
    () => checkForUpdate('2.1.0', async () => { const error = new Error('aborted'); error.name = 'AbortError'; throw error; }),
    (error) => error instanceof UpdateCheckError && error.code === 'timeout',
  );
  await assert.rejects(
    () => checkForUpdate('2.1.0', async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad json'); } })),
    (error) => error instanceof UpdateCheckError && error.code === 'invalid',
  );
});

test('evaluateRelease only accepts credential-free HTTPS links', () => {
  const result = evaluateRelease('2.1.0', {
    tag_name: 'v2.2.0',
    html_url: 'http://github.com/Jayden-sz/liquidglass-newtab/releases/tag/v2.2.0',
    assets: [
      { name: 'dist.zip', browser_download_url: 'https://user:pass@evil.example.com/dist.zip' },
      { name: 'other.zip', browser_download_url: 'http://evil.example.com/dist.zip' },
    ],
  });
  assert.equal(result.releaseUrl, RELEASES_PAGE);
  assert.equal(result.downloadUrl, RELEASES_PAGE);
});

test('getCurrentVersion returns a non-empty fallback outside extension pages', () => {
  assert.match(getCurrentVersion(), /^\d+\.\d+\.\d+/);
});