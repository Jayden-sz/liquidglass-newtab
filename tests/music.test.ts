import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CROSSFADE_MAX_SEC,
  CROSSFADE_MIN_SEC,
  autoCrossfadeLeadSec,
  crossfadeDurationSec,
  equalPowerGains,
  nextTrackId,
  shouldAutoCrossfade,
} from '../src/lib/musicCrossfade';
import { AI_IMAGE_UPLOAD_WAIT_MS, imageUploadWaitMs } from '../src/lib/aiSearch';
import type { AiTarget } from '../src/lib/searchEngines';

test('crossfade duration scales with track length and stays inside safe bounds', () => {
  assert.equal(crossfadeDurationSec(0), CROSSFADE_MAX_SEC);
  assert.equal(crossfadeDurationSec(Number.NaN), CROSSFADE_MAX_SEC);
  assert.equal(crossfadeDurationSec(-10), CROSSFADE_MAX_SEC);
  // 短音频不能一响起就淡出
  assert.equal(crossfadeDurationSec(1.5), CROSSFADE_MIN_SEC);
  assert.equal(crossfadeDurationSec(2), CROSSFADE_MIN_SEC);
  assert.equal(crossfadeDurationSec(10), 3);
  assert.equal(crossfadeDurationSec(45), CROSSFADE_MAX_SEC);
});

test('auto crossfade lead covers long, medium and edge durations', () => {
  assert.equal(autoCrossfadeLeadSec(0), 0);
  assert.equal(autoCrossfadeLeadSec(Number.NaN), 0);
  assert.equal(autoCrossfadeLeadSec(5), 1.2);
  assert.equal(autoCrossfadeLeadSec(10), 1.2);
  assert.ok(Math.abs(autoCrossfadeLeadSec(30) - 3.6) < 1e-9);
  assert.equal(autoCrossfadeLeadSec(120), CROSSFADE_MAX_SEC);
});

test('shouldAutoCrossfade skips short tracks, single-repeat and single-track libraries', () => {
  assert.equal(shouldAutoCrossfade(180, 179, 'order', 1), false);
  assert.equal(shouldAutoCrossfade(180, 179, 'one', 3), false);
  assert.equal(shouldAutoCrossfade(5.9, 5.8, 'order', 3), false);
  assert.equal(shouldAutoCrossfade(180, 0, 'order', 3), false);
  assert.equal(shouldAutoCrossfade(Number.NaN, 100, 'order', 3), false);
  assert.equal(shouldAutoCrossfade(180, Number.NaN, 'order', 3), false);

  // 长曲剩 6 秒（提前量上限）以内才触发，刚刚超过上限时不切歌
  assert.equal(shouldAutoCrossfade(180, 173.8, 'order', 3), false);
  assert.equal(shouldAutoCrossfade(180, 174.2, 'order', 3), true);
  // 已经到末尾（剩余 <= 0.2 秒）交给 ended 处理
  assert.equal(shouldAutoCrossfade(180, 179.9, 'order', 3), false);
  assert.equal(shouldAutoCrossfade(30, 26.5, 'shuffle', 4), true);
});

test('equal power curve is monotonic, bounded and keeps summed power constant', () => {
  const samples = [0, 0.25, 0.5, 0.75, 1];
  let lastOut = 1.0001;
  let lastIn = -0.0001;
  for (const progress of samples) {
    const { out, in: incoming } = equalPowerGains(progress);
    assert.ok(out <= lastOut);
    assert.ok(incoming >= lastIn);
    assert.ok(Math.abs(out * out + incoming * incoming - 1) < 1e-9);
    lastOut = out;
    lastIn = incoming;
  }
  assert.deepEqual(equalPowerGains(-1), equalPowerGains(0));
  assert.deepEqual(equalPowerGains(2), equalPowerGains(1));
  assert.deepEqual(equalPowerGains(Number.NaN), equalPowerGains(0));
});

test('nextTrackId follows order / reverse / shuffle rules without repeating the current track', () => {
  const tracks = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.equal(nextTrackId([], null, 'order', 1), null);
  assert.equal(nextTrackId([{ id: 'solo' }], 'solo', 'order', 1), 'solo');
  assert.equal(nextTrackId(tracks, 'b', 'order', 1), 'c');
  assert.equal(nextTrackId(tracks, 'c', 'order', 1), 'a');
  assert.equal(nextTrackId(tracks, 'a', 'order', -1), 'c');
  assert.equal(nextTrackId(tracks, 'b', 'reverse', 1), 'a');
  assert.equal(nextTrackId(tracks, 'b', 'reverse', -1), 'c');
  assert.equal(nextTrackId(tracks, 'b', 'one', 1), 'c');
  // 当前 id 不在曲库里时从第一首开始参与选择
  assert.equal(nextTrackId(tracks, 'missing', 'order', 1), 'b');

  for (const roll of [0, 0.2, 0.5, 0.99]) {
    const picked = nextTrackId(tracks, 'b', 'shuffle', 1, () => roll);
    assert.notEqual(picked, 'b');
    assert.ok(picked === 'a' || picked === 'c');
  }
  assert.equal(nextTrackId(tracks, 'a', 'shuffle', 1, () => 0), 'b');
  assert.equal(nextTrackId(tracks, 'c', 'shuffle', 1, () => 0.99), 'b');
  assert.equal(nextTrackId(tracks, 'missing', 'shuffle', 1, () => 0), 'b');
});

test('AI image upload wait defaults DeepSeek to five seconds and disables waiting without an image', () => {
  assert.equal(AI_IMAGE_UPLOAD_WAIT_MS.deepseek, 5000);
  assert.equal(imageUploadWaitMs('deepseek', true), 5000);
  assert.equal(imageUploadWaitMs('deepseek', false), 0);
  for (const target of Object.keys(AI_IMAGE_UPLOAD_WAIT_MS) as AiTarget[]) {
    const wait = imageUploadWaitMs(target, true);
    assert.ok(wait >= 2000 && wait <= 15000, `${target} wait out of range: ${wait}`);
  }
  assert.equal(imageUploadWaitMs('unknown-engine' as AiTarget, true), 2800);
});
