import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { state, runAccountResetHooks } from './state.js';
import { PREVIEW_UID } from './preview.js';
import { clearSummaryCache, renderSummary } from './summary.js';

function createSummaryDomHarness() {
  const storageMap = new Map();
  const storage = {
    getItem: k => (storageMap.has(k) ? storageMap.get(k) : null),
    setItem: (k, v) => { storageMap.set(String(k), String(v)); },
    removeItem: k => { storageMap.delete(k); },
    clear: () => storageMap.clear()
  };

  class HostEl {
    constructor(id) {
      this.id = id;
      this.dataset = {};
      this.listeners = new Map();
      this.innerHTML = '';
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    querySelector() {
      return null;
    }
    clickMode(mode) {
      const fakeBtn = {
        dataset: { hsMode: mode },
        closest: s => (s === '[data-hs-mode]' ? fakeBtn : null)
      };
      for (const fn of this.listeners.get('click') || []) {
        fn({ target: fakeBtn });
      }
    }
  }

  const host = new HostEl('health-snapshot');
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('document', {
    querySelector: sel => (sel === '#health-snapshot' ? host : null),
    querySelectorAll: () => []
  });

  return { host, storage };
}

describe('summary preview cache isolation and authenticated caching', () => {
  beforeEach(() => {
    state.isPreview = false;
    state.uid = null;
    state.loaded = { period: false, body: false, todayFood: false };
    state.period = [];
    state.body = [];
    state.expenses = [];
    state.workouts = [];
    runAccountResetHooks({ user: null, uid: null, isPreview: false, epoch: 0 });
  });

  afterEach(() => {
    clearSummaryCache();
    state.isPreview = false;
    state.uid = null;
    runAccountResetHooks({ user: null, uid: null, isPreview: false, epoch: 0 });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('imports isPreviewMode from preview.js rather than demo.js', () => {
    const source = readFileSync(new URL('./summary.js', import.meta.url), 'utf8');
    expect(source).toContain("from './preview.js'");
    expect(source).not.toContain("from './demo.js'");
  });

  it('never reads or writes summary_cache_* or hs_chart_mode_* in localStorage during Preview mode', () => {
    const { host, storage } = createSummaryDomHarness();
    storage.setItem(`summary_cache_${PREVIEW_UID}`, JSON.stringify({
      bodySeries: [{ date: '2026-12-01', weight: 99.9 }]
    }));
    storage.setItem(`hs_chart_mode_${PREVIEW_UID}`, 'bar');

    state.isPreview = true;
    state.uid = PREVIEW_UID;
    state.loaded = { period: true, body: true, todayFood: true };
    state.body = [{ date: '2026-12-20', weight: 58.2, sleepHours: 7.5, steps: 6400 }];
    runAccountResetHooks({ user: { uid: PREVIEW_UID, isPreview: true }, uid: PREVIEW_UID, isPreview: true, epoch: 1 });

    renderSummary();
    expect(host.innerHTML).toContain('58.2');
    expect(host.innerHTML).not.toContain('99.9');
    expect(host.innerHTML).toContain('data-hs-mode="combo" aria-pressed="true"');

    // Interactive chart mode switch updates UI in memory without writing localStorage
    host.clickMode('line');
    expect(host.innerHTML).toContain('data-hs-mode="line" aria-pressed="true"');
    expect(storage.getItem(`hs_chart_mode_${PREVIEW_UID}`)).toBe('bar');
    expect(JSON.parse(storage.getItem(`summary_cache_${PREVIEW_UID}`)).bodySeries[0].weight).toBe(99.9);

    // Unloaded preview state must not read stale summary_cache_preview
    state.loaded = { period: false, body: false, todayFood: false };
    state.body = [];
    renderSummary();
    expect(host.innerHTML).toContain('hs-skeleton');
    expect(host.innerHTML).not.toContain('99.9');
  });

  it('persists summary_cache_{uid} and hs_chart_mode_{uid} for authenticated users and isolates switches', () => {
    const { host, storage } = createSummaryDomHarness();

    state.isPreview = false;
    state.uid = 'alice';
    state.loaded = { period: true, body: true, todayFood: true };
    state.body = [{ date: '2026-12-20', weight: 61.4, sleepHours: 7, steps: 5000 }];
    runAccountResetHooks({ user: { uid: 'alice' }, uid: 'alice', isPreview: false, epoch: 2 });

    renderSummary();
    expect(JSON.parse(storage.getItem('summary_cache_alice')).body.weight.v).toBe(61.4);

    host.clickMode('line');
    expect(storage.getItem('hs_chart_mode_alice')).toBe('line');

    // Entering Preview mode clears/resets active state without corrupting Alice's saved keys
    state.isPreview = true;
    state.uid = PREVIEW_UID;
    state.loaded = { period: true, body: true, todayFood: true };
    state.body = [{ date: '2026-12-21', weight: 52.0 }];
    runAccountResetHooks({ user: { uid: PREVIEW_UID, isPreview: true }, uid: PREVIEW_UID, isPreview: true, epoch: 3 });

    renderSummary();
    expect(host.innerHTML).toContain('data-hs-mode="combo" aria-pressed="true"');
    expect(host.innerHTML).toContain('52');
    expect(storage.getItem('hs_chart_mode_alice')).toBe('line');

    // Exiting back to Bob uses Bob's namespace cleanly and can hydrate cached summary while loading
    state.isPreview = false;
    storage.setItem('summary_cache_bob', JSON.stringify({
      bodySeries: [{ date: '2026-12-19', weight: 74.5 }]
    }));
    state.uid = 'bob';
    state.loaded = { period: false, body: false, todayFood: false };
    state.body = [];
    runAccountResetHooks({ user: { uid: 'bob' }, uid: 'bob', isPreview: false, epoch: 4 });

    renderSummary();
    expect(host.innerHTML).toContain('74.5');
    expect(host.innerHTML).toContain('data-hs-mode="combo" aria-pressed="true"');

    // Switching from Alice to Charlie with no cache must show loading skeleton (never Alice's cache)
    state.uid = 'charlie';
    state.loaded = { period: false, body: false, todayFood: false };
    state.body = [];
    runAccountResetHooks({ user: { uid: 'charlie' }, uid: 'charlie', isPreview: false, epoch: 5 });

    renderSummary();
    expect(host.innerHTML).toContain('hs-skeleton');
    expect(host.innerHTML).not.toContain('61.4');
    expect(host.innerHTML).not.toContain('74.5');

    // Re-logging in as Alice restores Alice's own saved chart mode & cached summary cleanly
    state.uid = 'alice';
    state.loaded = { period: false, body: false, todayFood: false };
    state.body = [];
    runAccountResetHooks({ user: { uid: 'alice' }, uid: 'alice', isPreview: false, epoch: 6 });

    renderSummary();
    expect(host.innerHTML).toContain('61.4');
    expect(host.innerHTML).toContain('data-hs-mode="line" aria-pressed="true"');

    clearSummaryCache('alice');
    expect(storage.getItem('summary_cache_alice')).toBeNull();
  });
});
