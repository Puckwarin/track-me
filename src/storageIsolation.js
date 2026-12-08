export const PREVIEW_STORAGE_UID = 'preview-guest';
export const LEGACY_QUARANTINE_KEY = 'trackme_legacy_storage_backup_v1';

export const STORAGE_CATEGORIES = Object.freeze({
  ACCOUNT_LEVEL: 'Account-level',
  DEVICE_LEVEL: 'Device-level',
  SHARED_GLOBAL: 'Shared/global',
  UNCERTAIN: 'Uncertain — requires further owner decision'
});

export const UNTOUCHED_UNCERTAIN_KEYS = Object.freeze([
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
]);

export const BROWSER_STORAGE_INVENTORY = Object.freeze([
  // Category 1: Account-level (12 entries)
  {
    id: 'INV-01',
    storage: 'localStorage',
    keyOrPrefix: 'trackme-device-pin:${uid}',
    modules: ['src/local-lock.js'],
    category: STORAGE_CATEGORIES.ACCOUNT_LEVEL,
    phase1Action: 'Already UID-scoped; untouched'
  },
  {
    id: 'INV-02',
    storage: 'localStorage',
    keyOrPrefix: 'trackme-navigation-v1:${uid}',
    modules: ['src/navigation.js', 'src/navigationSettings.js'],
    category: STORAGE_CATEGORIES.ACCOUNT_LEVEL,
    phase1Action: 'Already UID-scoped; Preview cleanup verified'
  },
  {
    id: 'INV-03',
    storage: 'localStorage',
    keyOrPrefix: 'trackme_home_widgets:v1:${uid}',
    modules: ['src/home.js'],
    category: STORAGE_CATEGORIES.ACCOUNT_LEVEL,
    phase1Action: 'Already UID-scoped; Preview cleanup verified'
  },
  {
    id: 'INV-04',
    storage: 'localStorage',
    keyOrPrefix: 'trackme_quick_defaults:v1:${uid}',
    modules: ['src/quickCapture.js'],
    category: STORAGE_CATEGORIES.ACCOUNT_LEVEL,
    phase1Action: 'Already UID-scoped; added Preview key cleanup'
  },
  {
    id: 'INV-05',
    storage: 'localStorage',
    keyOrPrefix: 'trackme_overview_compare_v1:${uid}',
    modules: ['src/overviewCharts.js'],
    category: STORAGE_CATEGORIES.ACCOUNT_LEVEL,
    phase1Action: 'Already UID-scoped; added Preview/anon cleanup and prefsUid reset on auth switch'
  },
  {
    id: 'INV-06',
    storage: 'localStorage',
    keyOrPrefix: 'trackme:onboarding:v1:${uid}',
    modules: ['src/onboardingState.js', 'src/onboarding.js'],
    category: STORAGE_CATEGORIES.ACCOUNT_LEVEL,
    phase1Action: 'Already UID-scoped; added Preview key cleanup'
  },
  {
    id: 'INV-07',
    storage: 'localStorage',
    keyOrPrefix: 'summary_cache_${uid}',
    modules: ['src/summary.js'],
    category: STORAGE_CATEGORIES.ACCOUNT_LEVEL,
    phase1Action: 'Already UID-scoped; cleared via captured previousUid on logout/switch and Preview cleanup'
  },
  {
    id: 'INV-08',
    storage: 'localStorage',
    keyOrPrefix: 'hs_chart_mode_${uid}',
    modules: ['src/summary.js'],
    category: STORAGE_CATEGORIES.ACCOUNT_LEVEL,
    phase1Action: 'Already UID-scoped; added Preview cleanup and in-memory mode reset'
  },
  {
    id: 'INV-09',
    storage: 'localStorage',
    keyOrPrefix: 'trackme_overview_cache_v1',
    modules: ['src/overviewLogic.js'],
    category: STORAGE_CATEGORIES.ACCOUNT_LEVEL,
    phase1Action: 'Internal entries keyed by ${uid}:${count}; added Preview entry cleanup on Preview exit'
  },
  {
    id: 'INV-10',
    storage: 'localStorage',
    keyOrPrefix: 'trackme-reminder-dismissed:${uid} (legacy: reminder_dismissed)',
    modules: ['src/period.js', 'src/periodStats.js', 'src/reminders.js'],
    category: STORAGE_CATEGORIES.ACCOUNT_LEVEL,
    phase1Action: 'Migrated non-destructively via reversible quarantine backup to UID-scoped key + Preview cleanup'
  },
  {
    id: 'INV-11',
    storage: 'localStorage',
    keyOrPrefix: 'trackme-reminder-notified:${uid} (legacy: reminder_notified)',
    modules: ['src/period.js'],
    category: STORAGE_CATEGORIES.ACCOUNT_LEVEL,
    phase1Action: 'Migrated non-destructively via reversible quarantine backup to UID-scoped key + Preview cleanup'
  },
  {
    id: 'INV-12',
    storage: 'sessionStorage',
    keyOrPrefix: 'trackme_last_overview_range:${uid} (legacy: trackme_last_overview_range)',
    modules: ['src/overviewCharts.js'],
    category: STORAGE_CATEGORIES.ACCOUNT_LEVEL,
    phase1Action: 'Migrated to UID-scoped sessionStorage key + cleared on Preview exit + reset in-memory lastOverviewRange'
  },

  // Category 2: Device-level (3 entries)
  {
    id: 'INV-13',
    storage: 'sessionStorage',
    keyOrPrefix: 'active_tab',
    modules: ['src/app.js', 'src/navigationSettings.js'],
    category: STORAGE_CATEGORIES.DEVICE_LEVEL,
    phase1Action: 'Cleared on account switch/logout so Account A tab does not override Account B'
  },
  {
    id: 'INV-14',
    storage: 'sessionStorage',
    keyOrPrefix: 'trackme-chunk-reloaded',
    modules: ['src/app.js'],
    category: STORAGE_CATEGORIES.DEVICE_LEVEL,
    phase1Action: 'Device chunk preload loop guard; kept device-level'
  },
  {
    id: 'INV-15',
    storage: 'localStorage',
    keyOrPrefix: 'trackme-vapid-public',
    modules: ['src/push.js'],
    category: STORAGE_CATEGORIES.DEVICE_LEVEL,
    phase1Action: 'Device/origin Web Push public key; kept device-level'
  },

  // Category 3: Shared/global (3 entries)
  {
    id: 'INV-16',
    storage: 'localStorage',
    keyOrPrefix: 'trackme_nutrition_v1',
    modules: ['src/nutrition.js'],
    category: STORAGE_CATEGORIES.SHARED_GLOBAL,
    phase1Action: 'Shared public nutrition cache (no PII); kept shared/global'
  },
  {
    id: 'INV-17',
    storage: 'localStorage',
    keyOrPrefix: 'trackme_foodsearch_v1',
    modules: ['src/foodsearch.js'],
    category: STORAGE_CATEGORIES.SHARED_GLOBAL,
    phase1Action: 'Shared public food lookup cache (no PII); kept shared/global'
  },
  {
    id: 'INV-18',
    storage: 'localStorage',
    keyOrPrefix: 'trackme_eximg_v1',
    modules: ['src/exerciseMedia.js'],
    category: STORAGE_CATEGORIES.SHARED_GLOBAL,
    phase1Action: 'Shared public exercise image cache (no PII); kept shared/global'
  },

  // Category 4: Uncertain — requires further owner decision (DEC-06 B: DO NOT MODIFY OR MOVE)
  {
    id: 'INV-19',
    storage: 'localStorage',
    keyOrPrefix: 'gemini_key, groq_key, openrouter_key',
    modules: ['src/services/aiService.js', 'src/settings.js'],
    category: STORAGE_CATEGORIES.UNCERTAIN,
    phase1Action: 'Left untouched per DEC-06 B (requires owner decision: device vs account)'
  },
  {
    id: 'INV-20',
    storage: 'localStorage',
    keyOrPrefix: 'trackme_ai_cooldown_*, trackme_ai_model_cooldown_*',
    modules: ['src/services/aiService.js'],
    category: STORAGE_CATEGORIES.UNCERTAIN,
    phase1Action: 'Left untouched per DEC-06 B (coupled to provider API keys)'
  },
  {
    id: 'INV-21',
    storage: 'localStorage',
    keyOrPrefix: 'usda_key',
    modules: ['src/foodsearch.js'],
    category: STORAGE_CATEGORIES.UNCERTAIN,
    phase1Action: 'Left untouched per DEC-06 B (requires owner decision: device vs account)'
  },
  {
    id: 'INV-22',
    storage: 'localStorage',
    keyOrPrefix: 'period_remind_days, remind_days',
    modules: ['src/periodStats.js'],
    category: STORAGE_CATEGORIES.UNCERTAIN,
    phase1Action: 'Left untouched per DEC-06 B (requires owner decision on UID-scoping vs Firestore profile)'
  },
  {
    id: 'INV-23',
    storage: 'localStorage',
    keyOrPrefix: 'trackme-builtin-favorites, trackme-hidden-builtins',
    modules: ['src/foodConstants.js', 'src/food.js'],
    category: STORAGE_CATEGORIES.UNCERTAIN,
    phase1Action: 'Left untouched per DEC-06 B (requires owner decision on account food library scoping)'
  },
  {
    id: 'INV-24',
    storage: 'localStorage',
    keyOrPrefix: 'trackme_wa_auto_rest, trackme_wa_rest_sec, trackme_wa_rest_alert',
    modules: ['src/workoutActive.js'],
    category: STORAGE_CATEGORIES.UNCERTAIN,
    phase1Action: 'Left untouched per DEC-06 B (requires owner decision: device vs account)'
  },
  {
    id: 'INV-25',
    storage: 'localStorage',
    keyOrPrefix: 'trackme_sync_logs, last_sync',
    modules: ['src/sync.js'],
    category: STORAGE_CATEGORIES.UNCERTAIN,
    phase1Action: 'Left untouched per DEC-06 B (requires owner decision: device log vs account isolation)'
  },
  {
    id: 'INV-26',
    storage: 'localStorage',
    keyOrPrefix: 'trackme_ai_chat_history, trackme_ai_chat_role, trackme_ai_chat_custom_role, trackme_ai_chat_prefer_local',
    modules: ['src/chatWidget.js'],
    category: STORAGE_CATEGORIES.UNCERTAIN,
    phase1Action: 'Left untouched per DEC-06 B (note: history may include sensitive text/receipts; prioritized for owner decision)'
  },
  {
    id: 'INV-27',
    storage: 'localStorage',
    keyOrPrefix: 'room_code',
    modules: ['src/migrate.js'],
    category: STORAGE_CATEGORIES.UNCERTAIN,
    phase1Action: 'Left untouched per DEC-06 B (legacy room-code prefill)'
  }
]);

function defaultLocalStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function defaultSessionStorage() {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

function normalizeUid(uid) {
  const clean = typeof uid === 'string' ? uid.trim() : '';
  return clean || null;
}

export function reminderDismissedKey(uid) {
  const cleanUid = normalizeUid(uid);
  return cleanUid ? `trackme-reminder-dismissed:${cleanUid}` : null;
}

export function reminderNotifiedKey(uid) {
  const cleanUid = normalizeUid(uid);
  return cleanUid ? `trackme-reminder-notified:${cleanUid}` : null;
}

export function overviewRangeKey(uid) {
  const cleanUid = normalizeUid(uid);
  return cleanUid ? `trackme_last_overview_range:${cleanUid}` : null;
}

export function getScopedPeriodDismissed(uid, store = defaultLocalStorage()) {
  const key = reminderDismissedKey(uid);
  if (!key || !store) return '';
  try {
    return store.getItem(key) || '';
  } catch {
    return '';
  }
}

export function setScopedPeriodDismissed(uid, dateStr, store = defaultLocalStorage()) {
  const key = reminderDismissedKey(uid);
  if (!key || !store) return false;
  try {
    if (!dateStr) store.removeItem(key);
    else store.setItem(key, String(dateStr));
    return true;
  } catch {
    return false;
  }
}

export function clearScopedPeriodDismissed(uid, store = defaultLocalStorage()) {
  const key = reminderDismissedKey(uid);
  if (!key || !store) return false;
  try {
    store.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function getScopedPeriodNotified(uid, store = defaultLocalStorage()) {
  const key = reminderNotifiedKey(uid);
  if (!key || !store) return '';
  try {
    return store.getItem(key) || '';
  } catch {
    return '';
  }
}

export function setScopedPeriodNotified(uid, dateStr, store = defaultLocalStorage()) {
  const key = reminderNotifiedKey(uid);
  if (!key || !store) return false;
  try {
    if (!dateStr) store.removeItem(key);
    else store.setItem(key, String(dateStr));
    return true;
  } catch {
    return false;
  }
}

export function getScopedOverviewRange(uid, store = defaultSessionStorage()) {
  const key = overviewRangeKey(uid);
  if (!key || !store) return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.from && parsed.to) {
      return {
        from: String(parsed.from),
        to: String(parsed.to),
        ...(parsed.label ? { label: String(parsed.label) } : {})
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function setScopedOverviewRange(uid, range, store = defaultSessionStorage()) {
  const key = overviewRangeKey(uid);
  if (!key || !store || !range?.from || !range?.to) return false;
  try {
    store.setItem(key, JSON.stringify({
      from: String(range.from),
      to: String(range.to),
      ...(range.label ? { label: String(range.label) } : {})
    }));
    return true;
  } catch {
    return false;
  }
}

/**
 * Non-destructive quarantine of confirmed un-scoped legacy Account-level keys.
 * Preserves values in LEGACY_QUARANTINE_KEY for explicit rollback and removes
 * ambiguous global keys so they are never auto-assigned to whichever account
 * signs in next. Never modifies any Uncertain key (DEC-06 B).
 */
export function quarantineLegacyGlobalKeys({
  local = defaultLocalStorage(),
  session = defaultSessionStorage()
} = {}) {
  const quarantined = { local: {}, session: {} };
  let foundAny = false;

  if (local) {
    for (const legacyKey of ['reminder_dismissed', 'reminder_notified']) {
      try {
        const val = local.getItem(legacyKey);
        if (val !== null) {
          quarantined.local[legacyKey] = val;
          foundAny = true;
        }
      } catch {}
    }
  }

  if (session) {
    try {
      const val = session.getItem('trackme_last_overview_range');
      if (val !== null) {
        quarantined.session.trackme_last_overview_range = val;
        foundAny = true;
      }
    } catch {}
  }

  if (!foundAny) {
    return { quarantined: false, keys: [] };
  }

  if (!local) {
    // Abort removal from both localStorage and sessionStorage when backup storage is unavailable.
    return { quarantined: false, keys: [], error: 'backup-write-failed' };
  }

  let existingBackup = null;
  try {
    const raw = local.getItem(LEGACY_QUARANTINE_KEY);
    if (raw) existingBackup = JSON.parse(raw);
  } catch {}

  const nextBackup = {
    version: 1,
    quarantinedAt: existingBackup?.quarantinedAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    local: { ...(existingBackup?.local || {}), ...quarantined.local },
    session: { ...(existingBackup?.session || {}), ...quarantined.session }
  };

  try {
    local.setItem(LEGACY_QUARANTINE_KEY, JSON.stringify(nextBackup));
  } catch {
    // Abort removal if backup persistence fails so no local or session data is discarded silently.
    return { quarantined: false, keys: [], error: 'backup-write-failed' };
  }

  for (const legacyKey of Object.keys(quarantined.local)) {
    try { local.removeItem(legacyKey); } catch {}
  }

  if (session) {
    for (const legacyKey of Object.keys(quarantined.session)) {
      try { session.removeItem(legacyKey); } catch {}
    }
  }

  return {
    quarantined: true,
    keys: [...Object.keys(quarantined.local), ...Object.keys(quarantined.session)]
  };
}

export function rollbackLegacyGlobalKeys({
  local = defaultLocalStorage(),
  session = defaultSessionStorage()
} = {}) {
  if (!local) return { restored: false, keys: [] };
  let parsed = null;
  try {
    const raw = local.getItem(LEGACY_QUARANTINE_KEY);
    if (!raw) return { restored: false, keys: [] };
    parsed = JSON.parse(raw);
  } catch {
    return { restored: false, keys: [] };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { restored: false, keys: [] };
  }

  const restoredKeys = [];
  for (const [key, val] of Object.entries(parsed.local || {})) {
    try {
      local.setItem(key, String(val));
      restoredKeys.push(key);
    } catch {}
  }
  if (session) {
    for (const [key, val] of Object.entries(parsed.session || {})) {
      try {
        session.setItem(key, String(val));
        restoredKeys.push(key);
      } catch {}
    }
  }
  return { restored: restoredKeys.length > 0, keys: restoredKeys };
}

export function clearPreviewScopedStorage({
  local = defaultLocalStorage(),
  session = defaultSessionStorage(),
  previewUid = PREVIEW_STORAGE_UID
} = {}) {
  if (local) {
    const localKeys = [
      `trackme-navigation-v1:${previewUid}`,
      `trackme_home_widgets:v1:${previewUid}`,
      `trackme_quick_defaults:v1:${previewUid}`,
      `trackme_overview_compare_v1:${previewUid}`,
      'trackme_overview_compare_v1:anon',
      `trackme:onboarding:v1:${previewUid}`,
      `summary_cache_${previewUid}`,
      `hs_chart_mode_${previewUid}`,
      `trackme-reminder-dismissed:${previewUid}`,
      `trackme-reminder-notified:${previewUid}`
    ];
    for (const key of localKeys) {
      try { local.removeItem(key); } catch {}
    }
    try {
      const overviewRaw = local.getItem('trackme_overview_cache_v1');
      if (overviewRaw) {
        const parsed = JSON.parse(overviewRaw);
        if (parsed && typeof parsed === 'object') {
          let changed = false;
          for (const k of Object.keys(parsed)) {
            if (k.startsWith(`${previewUid}:`)) {
              delete parsed[k];
              changed = true;
            }
          }
          if (changed) {
            if (Object.keys(parsed).length === 0) local.removeItem('trackme_overview_cache_v1');
            else local.setItem('trackme_overview_cache_v1', JSON.stringify(parsed));
          }
        }
      }
    } catch {}
  }

  if (session) {
    try { session.removeItem(`trackme_last_overview_range:${previewUid}`); } catch {}
    try { session.removeItem('trackme_last_overview_range:anon'); } catch {}
  }
}
