import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BROWSER_STORAGE_INVENTORY,
  LEGACY_QUARANTINE_KEY,
  PREVIEW_STORAGE_UID,
  STORAGE_CATEGORIES,
  UNTOUCHED_UNCERTAIN_KEYS,
  clearPreviewScopedStorage,
  clearScopedPeriodDismissed,
  getScopedOverviewRange,
  getScopedPeriodDismissed,
  getScopedPeriodNotified,
  quarantineLegacyGlobalKeys,
  rollbackLegacyGlobalKeys,
  setScopedOverviewRange,
  setScopedPeriodDismissed,
  setScopedPeriodNotified
} from './storageIsolation.js';
import { clearOverviewCacheForUid, readOverviewCache, writeOverviewCache } from './overviewLogic.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: i => [...map.keys()][i] ?? null,
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: k => { map.delete(k); },
    snapshot: () => Object.fromEntries(map.entries())
  };
}

describe('T-P1-04 browser storage inventory, UID scoping, quarantine, and DEC-06 B protection', () => {
  let local;
  let session;

  beforeEach(() => {
    local = createMemoryStorage();
    session = createMemoryStorage();
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('sessionStorage', session);
  });

  it('documents all 27 storage entries across the 4 exact categories and accounts for all keys used in src/', () => {
    expect(BROWSER_STORAGE_INVENTORY).toHaveLength(27);

    const counts = BROWSER_STORAGE_INVENTORY.reduce((acc, item) => {
      acc[item.category] = (acc[item.category] || 0) + 1;
      return acc;
    }, {});
    expect(counts[STORAGE_CATEGORIES.ACCOUNT_LEVEL]).toBe(12);
    expect(counts[STORAGE_CATEGORIES.DEVICE_LEVEL]).toBe(3);
    expect(counts[STORAGE_CATEGORIES.SHARED_GLOBAL]).toBe(3);
    expect(counts[STORAGE_CATEGORIES.UNCERTAIN]).toBe(9);

    // Verify all literal storage keys in src/*.js are covered by inventory or LEGACY_QUARANTINE_KEY
    const inventoryJoined = BROWSER_STORAGE_INVENTORY.map(i => i.keyOrPrefix).join('\n') + `\n${LEGACY_QUARANTINE_KEY}`;
    const expectedTokens = [
      'trackme-device-pin',
      'trackme-navigation-v1',
      'trackme_home_widgets:v1',
      'trackme_quick_defaults:v1',
      'trackme_overview_compare_v1',
      'trackme:onboarding:v1',
      'summary_cache_',
      'hs_chart_mode_',
      'trackme_overview_cache_v1',
      'trackme-reminder-dismissed',
      'trackme-reminder-notified',
      'trackme_last_overview_range',
      'active_tab',
      'trackme-chunk-reloaded',
      'trackme-vapid-public',
      'trackme_nutrition_v1',
      'trackme_foodsearch_v1',
      'trackme_eximg_v1',
      'gemini_key',
      'groq_key',
      'openrouter_key',
      'trackme_ai_cooldown_',
      'trackme_ai_model_cooldown_',
      'usda_key',
      'period_remind_days',
      'remind_days',
      'trackme-builtin-favorites',
      'trackme-hidden-builtins',
      'trackme_wa_auto_rest',
      'trackme_wa_rest_sec',
      'trackme_wa_rest_alert',
      'trackme_sync_logs',
      'last_sync',
      'trackme_ai_chat_history',
      'trackme_ai_chat_role',
      'trackme_ai_chat_custom_role',
      'trackme_ai_chat_prefer_local',
      'room_code'
    ];
    for (const token of expectedTokens) {
      expect(inventoryJoined).toContain(token);
    }

    // Ensure no legacy global usage of reminder_dismissed/reminder_notified/trackme_last_overview_range outside storageIsolation.js
    const srcDir = resolve(process.cwd(), 'src');
    const jsFiles = readdirSync(srcDir).filter(f => f.endsWith('.js') && !f.endsWith('.test.js'));
    const unmigratedFiles = [];
    for (const f of jsFiles) {
      if (f === 'storageIsolation.js') continue;
      const body = readFileSync(resolve(srcDir, f), 'utf8');
      if (/\b(?:reminder_dismissed|reminder_notified|trackme_last_overview_range)\b/.test(body)) {
        unmigratedFiles.push(f);
      }
    }
    expect(unmigratedFiles).toEqual([]);
  });

  it('isolates period reminder flags and last overview range strictly by UID and rejects empty/whitespace UIDs', () => {
    setScopedPeriodDismissed('user-A', '2026-11-25', local);
    setScopedPeriodNotified('user-A', '2026-11-24', local);
    setScopedOverviewRange('user-A', { from: '2026-11-01', to: '2026-11-07', label: 'สัปดาห์ A' }, session);

    expect(getScopedPeriodDismissed('user-A', local)).toBe('2026-11-25');
    expect(getScopedPeriodNotified('user-A', local)).toBe('2026-11-24');
    expect(getScopedOverviewRange('user-A', session)).toEqual({
      from: '2026-11-01',
      to: '2026-11-07',
      label: 'สัปดาห์ A'
    });

    // Account B sees completely empty values
    expect(getScopedPeriodDismissed('user-B', local)).toBe('');
    expect(getScopedPeriodNotified('user-B', local)).toBe('');
    expect(getScopedOverviewRange('user-B', session)).toBeNull();

    // Whitespace or null UID must never read/write keys
    expect(setScopedPeriodDismissed('   ', '2026-11-25', local)).toBe(false);
    expect(setScopedOverviewRange('', { from: '2026-11-01', to: '2026-11-07' }, session)).toBe(false);
    expect(writeOverviewCache('  ', 6, { food: [] })).toBeNull();

    clearScopedPeriodDismissed('user-A', local);
    expect(getScopedPeriodDismissed('user-A', local)).toBe('');
  });

  it('quarantines confirmed legacy keys after backup succeeds and restores them cleanly via rollback', () => {
    local.setItem('reminder_dismissed', '2026-11-18');
    local.setItem('reminder_notified', '2026-11-17');
    session.setItem('trackme_last_overview_range', JSON.stringify({ from: '2026-10-10', to: '2026-10-16', label: 'Old' }));

    const res = quarantineLegacyGlobalKeys({ local, session });
    expect(res.quarantined).toBe(true);
    expect(res.keys).toEqual(['reminder_dismissed', 'reminder_notified', 'trackme_last_overview_range']);

    // Legacy globals removed after backup written and NOT silently adopted by Account A or B
    expect(local.getItem('reminder_dismissed')).toBeNull();
    expect(local.getItem('reminder_notified')).toBeNull();
    expect(session.getItem('trackme_last_overview_range')).toBeNull();
    expect(getScopedPeriodDismissed('user-A', local)).toBe('');
    expect(getScopedOverviewRange('user-A', session)).toBeNull();

    // Backup holds preserved original values and rollback restores them identically
    const backup = JSON.parse(local.getItem(LEGACY_QUARANTINE_KEY));
    expect(backup.local.reminder_dismissed).toBe('2026-11-18');
    expect(backup.local.reminder_notified).toBe('2026-11-17');
    expect(backup.session.trackme_last_overview_range).toContain('2026-10-10');

    const restored = rollbackLegacyGlobalKeys({ local, session });
    expect(restored.restored).toBe(true);
    expect(local.getItem('reminder_dismissed')).toBe('2026-11-18');
    expect(local.getItem('reminder_notified')).toBe('2026-11-17');
    expect(JSON.parse(session.getItem('trackme_last_overview_range'))).toEqual({
      from: '2026-10-10',
      to: '2026-10-16',
      label: 'Old'
    });
  });

  it('does not delete sessionStorage legacy key when localStorage is unavailable', () => {
    session.setItem('trackme_last_overview_range', JSON.stringify({ from: '2026-10-10', to: '2026-10-16', label: 'KeepMe' }));

    const res = quarantineLegacyGlobalKeys({ local: null, session });
    expect(res).toEqual({ quarantined: false, keys: [], error: 'backup-write-failed' });
    expect(JSON.parse(session.getItem('trackme_last_overview_range'))).toEqual({
      from: '2026-10-10',
      to: '2026-10-16',
      label: 'KeepMe'
    });
  });

  it('does not delete localStorage or sessionStorage keys when localStorage.setItem fails to persist backup', () => {
    local.setItem('reminder_dismissed', '2026-11-18');
    local.setItem('reminder_notified', '2026-11-17');
    session.setItem('trackme_last_overview_range', JSON.stringify({ from: '2026-10-10', to: '2026-10-16', label: 'Safe' }));

    const failingLocal = {
      getItem: k => local.getItem(k),
      setItem: () => { throw new Error('QuotaExceededError'); },
      removeItem: k => local.removeItem(k)
    };

    const res = quarantineLegacyGlobalKeys({ local: failingLocal, session });
    expect(res).toEqual({ quarantined: false, keys: [], error: 'backup-write-failed' });
    expect(local.getItem('reminder_dismissed')).toBe('2026-11-18');
    expect(local.getItem('reminder_notified')).toBe('2026-11-17');
    expect(JSON.parse(session.getItem('trackme_last_overview_range'))).toEqual({
      from: '2026-10-10',
      to: '2026-10-16',
      label: 'Safe'
    });
  });

  it('clears preview-scoped storage on preview exit while preserving Account A keys and leaving ALL Uncertain keys untouched (DEC-06 B)', () => {
    // Populate Account A data
    setScopedPeriodDismissed('user-A', '2026-11-20', local);
    local.setItem('summary_cache_user-A', '{"text":"keep A"}');
    writeOverviewCache('user-A', 6, { food: [{ date: '2026-11-20', calories: 500 }] });

    // Populate Preview data
    setScopedPeriodDismissed(PREVIEW_STORAGE_UID, '2026-11-21', local);
    setScopedPeriodNotified(PREVIEW_STORAGE_UID, '2026-11-20', local);
    setScopedOverviewRange(PREVIEW_STORAGE_UID, { from: '2026-11-01', to: '2026-11-07' }, session);
    local.setItem(`summary_cache_${PREVIEW_STORAGE_UID}`, '{"text":"preview"}');
    local.setItem(`trackme-navigation-v1:${PREVIEW_STORAGE_UID}`, '{"landing":"home"}');
    local.setItem(`trackme_home_widgets:v1:${PREVIEW_STORAGE_UID}`, '{}');
    local.setItem(`trackme_quick_defaults:v1:${PREVIEW_STORAGE_UID}`, '{}');
    local.setItem(`trackme_overview_compare_v1:${PREVIEW_STORAGE_UID}`, '{}');
    local.setItem('trackme_overview_compare_v1:anon', '{}');
    local.setItem(`trackme:onboarding:v1:${PREVIEW_STORAGE_UID}`, 'done');
    local.setItem(`hs_chart_mode_${PREVIEW_STORAGE_UID}`, 'line');
    writeOverviewCache(PREVIEW_STORAGE_UID, 6, { food: [{ date: '2026-11-21', calories: 200 }] });

    // Populate ALL Uncertain keys (DEC-06 B: MUST NOT BE MODIFIED, MOVED, OR DELETED)
    const uncertainSnapshot = {};
    for (const k of UNTOUCHED_UNCERTAIN_KEYS) {
      const actualKey = k.endsWith('_') ? `${k}gemini` : k;
      const val = `untouched-value:${actualKey}`;
      local.setItem(actualKey, val);
      uncertainSnapshot[actualKey] = val;
    }

    // Run storage cleanup & quarantine operations
    quarantineLegacyGlobalKeys({ local, session });
    clearPreviewScopedStorage({ local, session, previewUid: PREVIEW_STORAGE_UID });
    clearScopedPeriodDismissed(PREVIEW_STORAGE_UID, local);
    clearOverviewCacheForUid(PREVIEW_STORAGE_UID);

    // Preview entries removed
    expect(getScopedPeriodDismissed(PREVIEW_STORAGE_UID, local)).toBe('');
    expect(getScopedPeriodNotified(PREVIEW_STORAGE_UID, local)).toBe('');
    expect(getScopedOverviewRange(PREVIEW_STORAGE_UID, session)).toBeNull();
    expect(local.getItem(`summary_cache_${PREVIEW_STORAGE_UID}`)).toBeNull();
    expect(local.getItem(`trackme-navigation-v1:${PREVIEW_STORAGE_UID}`)).toBeNull();
    expect(local.getItem('trackme_overview_compare_v1:anon')).toBeNull();
    expect(readOverviewCache(PREVIEW_STORAGE_UID, 6)).toBeNull();

    // Account A intact
    expect(getScopedPeriodDismissed('user-A', local)).toBe('2026-11-20');
    expect(local.getItem('summary_cache_user-A')).toBe('{"text":"keep A"}');
    expect(readOverviewCache('user-A', 6)?.food).toHaveLength(1);

    // Every Uncertain key remains 100% untouched
    for (const [actualKey, expectedVal] of Object.entries(uncertainSnapshot)) {
      expect(local.getItem(actualKey)).toBe(expectedVal);
    }
  });
});
