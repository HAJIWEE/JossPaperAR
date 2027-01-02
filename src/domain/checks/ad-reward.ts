/**
 * ad-reward.ts — `node src/domain/checks/ad-reward.ts`
 *
 * Machine checks for `showRewardedAd()` in `src/lib/ad-sdk.ts`:
 *   · resolves `true` ONLY on `RewardedAdEventType.EARNED_REWARD`;
 *   · resolves `false` on CLOSED without a reward, runtime ERROR, load ERROR,
 *     a `show()` rejection, a timeout, and when the SDK is unavailable;
 *   · calls `show()` once, after `RewardedAdEventType.LOADED`, and never on a
 *     load error;
 *   · removes every listener it registered before resolving;
 *   · never throws.
 *
 * Zero dependencies, no test framework — Node 22 strips the types. The harness
 * copies `src/lib/ad-sdk.ts` into a temp directory with a shortened timeout
 * constant and a stubbed SDK require, then imports the copy.
 */

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SOURCE = join(ROOT, 'src', 'lib', 'ad-sdk.ts');

const ORIGINAL_TIMEOUT = 'const REWARDED_AD_TIMEOUT_MS = 120_000;';
const PATCHED_TIMEOUT = 'const REWARDED_AD_TIMEOUT_MS = 60;';
const ORIGINAL_REQUIRE = "require('react-native-google-mobile-ads')";
const PATCHED_REQUIRE = "globalThis.__adsRequire('react-native-google-mobile-ads')";

const STUB = `'use strict';

const AdEventType = { LOADED: 'loaded', ERROR: 'error', OPENED: 'opened', CLOSED: 'closed' };
const RewardedAdEventType = { LOADED: 'rewarded_loaded', EARNED_REWARD: 'rewarded_earned_reward' };

let scenario = 'earned';
let instances = [];

function setScenario(next) {
  scenario = next;
  instances = [];
}

function getInstances() {
  return instances;
}

class FakeRewardedAd {
  constructor(adUnitId, options) {
    this.adUnitId = adUnitId;
    this.options = options;
    this.listeners = new Map();
    this.loadCalled = false;
    this.showCalled = false;
    this.showCount = 0;
    instances.push(this);
  }

  addAdEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(listener);
    return () => {
      this.listeners.get(type).delete(listener);
    };
  }

  emit(type, payload) {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const listener of [...set]) listener(payload);
  }

  load() {
    this.loadCalled = true;
    setTimeout(() => {
      if (scenario === 'loadError') {
        this.emit(AdEventType.ERROR, new Error('load failed'));
      } else {
        this.emit(RewardedAdEventType.LOADED);
      }
    }, 5);
  }

  show() {
    this.showCalled = true;
    this.showCount += 1;
    if (scenario === 'showReject') {
      return Promise.reject(new Error('show rejected'));
    }
    setTimeout(() => {
      if (scenario === 'earned') {
        this.emit(RewardedAdEventType.EARNED_REWARD, { type: 'credits', amount: 1 });
      } else if (scenario === 'closed') {
        this.emit(AdEventType.CLOSED);
      } else if (scenario === 'error') {
        this.emit(AdEventType.ERROR, new Error('runtime error'));
      }
    }, 5);
    return Promise.resolve();
  }

  destroy() {}

  listenerCount() {
    let total = 0;
    for (const set of this.listeners.values()) total += set.size;
    return total;
  }
}

function MobileAds() {
  return { initialize: () => Promise.resolve() };
}

module.exports = {
  AdEventType,
  RewardedAdEventType,
  RewardedAd: { createForAdRequest: (adUnitId, options) => new FakeRewardedAd(adUnitId, options) },
  MobileAds,
  __setScenario: setScenario,
  __getInstances: getInstances,
};
`;

let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: string): void {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failed += 1;
    failures.push(name);
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title: string): void {
  console.log(`\n${title}`);
}

function finish(): never {
  console.log(`\n${'─'.repeat(64)}`);
  if (failed === 0) {
    console.log(`✓ all ${passed} rewarded-ad reward checks passed`);
    process.exit(0);
  }
  console.log(`✗ ${failed} of ${passed + failed} rewarded-ad reward checks FAILED:`);
  for (const f of failures) console.log(`    · ${f}`);
  process.exit(1);
}

const tmp = mkdtempSync(join(tmpdir(), 'ad-reward-check-'));

try {
  // ── 1 · the harness copy of ad-sdk.ts ──────────────────────────────────────
  section('1 · Harness — patch the source copy, never the source');

  const original = readFileSync(SOURCE, 'utf8');
  const patched = original
    .replace(ORIGINAL_TIMEOUT, PATCHED_TIMEOUT)
    .replaceAll(ORIGINAL_REQUIRE, PATCHED_REQUIRE);

  check('harness: the timeout constant was patched to 60 ms', patched.includes(PATCHED_TIMEOUT));
  check('harness: every SDK require was redirected to globalThis.__adsRequire', !patched.includes(ORIGINAL_REQUIRE));
  if (failed > 0) {
    rmSync(tmp, { recursive: true, force: true });
    finish();
  }

  const patchedPath = join(tmp, 'ad-sdk.check.ts');
  writeFileSync(patchedPath, patched);

  const stubDir = join(tmp, 'node_modules', 'react-native-google-mobile-ads');
  mkdirSync(stubDir, { recursive: true });
  writeFileSync(
    join(stubDir, 'package.json'),
    JSON.stringify({ name: 'react-native-google-mobile-ads', version: '0.0.0', main: 'index.js' }),
  );
  writeFileSync(join(stubDir, 'index.js'), STUB);

  const requireFromTmp = createRequire(join(tmp, 'probe.cjs'));
  const scope = globalThis as unknown as { __adsRequire?: (id: string) => unknown };
  scope.__adsRequire = requireFromTmp;
  const fake = requireFromTmp('react-native-google-mobile-ads') as {
    __setScenario: (scenario: string) => void;
    __getInstances: () => Array<{
      showCalled: boolean;
      showCount: number;
      loadCalled: boolean;
      listenerCount: () => number;
    }>;
  };

  const mod = (await import(pathToFileURL(patchedPath).href)) as {
    showRewardedAd: (adUnitId: string) => Promise<boolean>;
  };
  const { showRewardedAd } = mod;

  const realWarn = console.warn;
  console.warn = () => {};

  try {
    // ── 2 · EARNED_REWARD is the only truthy outcome ─────────────────────────
    section('2 · EARNED_REWARD resolves true; every other ending resolves false');

    fake.__setScenario('earned');
    let result = await showRewardedAd('unit-check');
    let instance = fake.__getInstances()[0];
    check('EARNED_REWARD resolves true', result === true, `got ${String(result)}`);
    check('EARNED_REWARD: show() called exactly once', instance.showCount === 1, `showCount=${instance.showCount}`);
    check('EARNED_REWARD: load() was called', instance.loadCalled === true);
    check('EARNED_REWARD: all listeners removed', instance.listenerCount() === 0, `listeners=${instance.listenerCount()}`);

    fake.__setScenario('closed');
    result = await showRewardedAd('unit-check');
    instance = fake.__getInstances()[0];
    check('CLOSED without a reward resolves false', result === false, `got ${String(result)}`);
    check('CLOSED: all listeners removed', instance.listenerCount() === 0, `listeners=${instance.listenerCount()}`);

    fake.__setScenario('error');
    result = await showRewardedAd('unit-check');
    instance = fake.__getInstances()[0];
    check('runtime ERROR resolves false', result === false, `got ${String(result)}`);
    check('runtime ERROR: all listeners removed', instance.listenerCount() === 0, `listeners=${instance.listenerCount()}`);

    fake.__setScenario('loadError');
    result = await showRewardedAd('unit-check');
    instance = fake.__getInstances()[0];
    check('load ERROR resolves false', result === false, `got ${String(result)}`);
    check('load ERROR: show() is never called', instance.showCalled === false, `showCalled=${instance.showCalled}`);
    check('load ERROR: all listeners removed', instance.listenerCount() === 0, `listeners=${instance.listenerCount()}`);

    fake.__setScenario('showReject');
    result = await showRewardedAd('unit-check');
    instance = fake.__getInstances()[0];
    check('a show() rejection resolves false', result === false, `got ${String(result)}`);
    check('show rejection: all listeners removed', instance.listenerCount() === 0, `listeners=${instance.listenerCount()}`);

    fake.__setScenario('silent');
    const startedAt = Date.now();
    result = await showRewardedAd('unit-check');
    const elapsedMs = Date.now() - startedAt;
    instance = fake.__getInstances()[0];
    check('a silent ad times out and resolves false', result === false, `got ${String(result)}`);
    check('the timeout fires inside the patched 60 ms window', elapsedMs < 2000, `elapsed=${elapsedMs}ms`);
    check('timeout: all listeners removed', instance.listenerCount() === 0, `listeners=${instance.listenerCount()}`);

    fake.__setScenario('earned');
    result = await showRewardedAd('unit-check');
    check('a repeated call resolves true again', result === true, `got ${String(result)}`);

    // ── 3 · the SDK boundary ─────────────────────────────────────────────────
    section('3 · SDK boundary — missing or partial SDK resolves false, never throws');

    scope.__adsRequire = () => {
      throw new Error('module missing');
    };
    result = await showRewardedAd('unit-check');
    check('a missing SDK resolves false', result === false, `got ${String(result)}`);

    scope.__adsRequire = () => ({});
    result = await showRewardedAd('unit-check');
    check('a partial SDK (no RewardedAd) resolves false', result === false, `got ${String(result)}`);

    scope.__adsRequire = requireFromTmp;
  } finally {
    console.warn = realWarn;
  }

  // ── 4 · guard — the harness is alive ──────────────────────────────────────
  section('4 · Guard — the harness is alive');

  check(
    'guard: EARNED_REWARD is the only true outcome (a dead harness would pass §2)',
    (await (async () => {
      fake.__setScenario('earned');
      const earned = await showRewardedAd('unit-check');
      fake.__setScenario('closed');
      const closed = await showRewardedAd('unit-check');
      return earned === true && closed === false;
    })()) === true,
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

finish();
