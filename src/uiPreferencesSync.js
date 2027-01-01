import { createRecordRepository } from './repositories/recordRepository.js';
import { firestoreRecordStore } from './repositories/firestoreRecordStore.js';
import { state, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { isPreviewMode } from './preview.js';
import { readNavigationPreferences, saveNavigationPreferences } from './navigation.js';
import { HOME_WIDGET_IDS } from './home.js';
import { CATEGORIES } from './categories.js';
import { reportRuntimeError } from './runtimeErrorMonitor.js';

const recordRepository = createRecordRepository(firestoreRecordStore);
const WIDGET_STORAGE_KEY = 'trackme_home_widgets:v1:';
const NAV_DOC_ID = 'navigation';
const HW_DOC_ID = 'home_widgets';

const writeChains = new Map();
const migratedNavUids = new Set();
const migratedHwUids = new Set();
const lastSyncedNavFp = new Map();
const lastSyncedHwFp = new Map();

function resetUiPrefSync() {
  writeChains.clear();
  migratedNavUids.clear();
  migratedHwUids.clear();
  lastSyncedNavFp.clear();
  lastSyncedHwFp.clear();
}

registerAccountResetHook(resetUiPrefSync);

function enqueueWrite(key, fn) {
  const prev = writeChains.get(key) || Promise.resolve();
  const next = prev.then(fn, fn);
  writeChains.set(key, next.then(() => undefined, () => undefined));
  return next;
}

function normalizeNavForCloud(raw = {}) {
  const subnavOrder = raw?.subnavOrder && typeof raw.subnavOrder === 'object' && !Array.isArray(raw.subnavOrder)
    ? Object.fromEntries(
      Object.entries(raw.subnavOrder)
        .filter(([, arr]) => Array.isArray(arr))
        .map(([g, arr]) => [g, arr.filter(t => typeof t === 'string')])
    )
    : {};
  return {
    favorites: Array.isArray(raw?.favorites) ? raw.favorites.filter(t => typeof t === 'string').slice(0, 8) : [],
    hiddenTabs: Array.isArray(raw?.hiddenTabs) ? raw.hiddenTabs.filter(t => typeof t === 'string') : [],
    hiddenModules: Array.isArray(raw?.hiddenModules)
      ? raw.hiddenModules.filter(t => typeof t === 'string')
      : (Array.isArray(raw?.hiddenTabs) ? raw.hiddenTabs.filter(t => typeof t === 'string') : []),
    bottomNavTabs: Array.isArray(raw?.bottomNavTabs) ? raw.bottomNavTabs.filter(t => typeof t === 'string').slice(0, 4) : [],
    moreMenuOrder: Array.isArray(raw?.moreMenuOrder) ? raw.moreMenuOrder.filter(t => typeof t === 'string') : [],
    showChatEntry: typeof raw?.showChatEntry === 'boolean' ? raw.showChatEntry : true,
    landingPage: typeof raw?.landingPage === 'string' && raw.landingPage ? raw.landingPage : 'home',
    subnavOrder
  };
}

function normalizeHomeWidgets(raw = {}) {
  const requestedOrder = Array.isArray(raw?.order)
    ? [...new Set(raw.order.filter(id => HOME_WIDGET_IDS.includes(id)))]
    : [];
  const hiddenSource = raw?.hidden instanceof Set
    ? [...raw.hidden]
    : (Array.isArray(raw?.hidden) ? raw.hidden : []);
  const validShortcuts = new Set(CATEGORIES.flatMap(c => [c.key, c.tab]));
  return {
    order: [...requestedOrder, ...HOME_WIDGET_IDS.filter(id => !requestedOrder.includes(id))],
    hidden: [...new Set(hiddenSource.filter(id => HOME_WIDGET_IDS.includes(id)))],
    pinnedShortcuts: Array.isArray(raw?.pinnedShortcuts)
      ? [...new Set(raw.pinnedShortcuts.filter(item => validShortcuts.has(item)))]
      : []
  };
}

function fingerprint(obj) {
  try {
    return JSON.stringify(obj);
  } catch {
    return '';
  }
}

export function syncNavigationPreferencesToCloud(uid, preferences, { onError } = {}) {
  if (!uid || isPreviewMode() || state.uid !== uid) return Promise.resolve(false);
  const epoch = getAuthEpoch();
  const payload = normalizeNavForCloud(preferences);
  const fp = fingerprint(payload);
  lastSyncedNavFp.set(uid, fp);
  migratedNavUids.add(uid);

  return enqueueWrite(`${uid}:${NAV_DOC_ID}`, async () => {
    if (!isAuthEpochCurrent(epoch, uid)) return false;
    try {
      await recordRepository.replace(uid, 'settings', {
        ...payload,
        id: NAV_DOC_ID,
        kind: NAV_DOC_ID,
        schemaVersion: '1.0',
        updatedAt: new Date()
      });
      return true;
    } catch (err) {
      if (lastSyncedNavFp.get(uid) === fp) lastSyncedNavFp.delete(uid);
      if (isAuthEpochCurrent(epoch, uid)) {
        if (typeof onError === 'function') onError(err);
        else reportRuntimeError(err, { category: 'firebase', source: 'sync' });
      }
      return false;
    }
  });
}

export function resetNavigationPreferencesInCloud(uid, { onError } = {}) {
  if (!uid || isPreviewMode() || state.uid !== uid) return Promise.resolve(false);
  const epoch = getAuthEpoch();
  lastSyncedNavFp.delete(uid);
  migratedNavUids.add(uid);

  return enqueueWrite(`${uid}:${NAV_DOC_ID}`, async () => {
    if (!isAuthEpochCurrent(epoch, uid)) return false;
    try {
      await recordRepository.delete(uid, 'settings', NAV_DOC_ID);
      return true;
    } catch (err) {
      if (isAuthEpochCurrent(epoch, uid)) {
        if (typeof onError === 'function') onError(err);
        else reportRuntimeError(err, { category: 'firebase', source: 'sync' });
      }
      return false;
    }
  });
}

export function applyCloudNavigationPreferences(uid, cloudDoc) {
  if (!uid || isPreviewMode() || state.uid !== uid) return false;
  if (!cloudDoc) {
    // One-time migration: if user already customized locally before cloud sync existed, push once.
    if (!migratedNavUids.has(uid)) {
      migratedNavUids.add(uid);
      const local = readNavigationPreferences(uid);
      if (local.customized) {
        void syncNavigationPreferencesToCloud(uid, local);
      }
    }
    return false;
  }

  migratedNavUids.add(uid);
  const cloudSafe = normalizeNavForCloud(cloudDoc);
  const cloudFp = fingerprint(cloudSafe);
  if (lastSyncedNavFp.get(uid) === cloudFp) return false;

  const local = readNavigationPreferences(uid);
  const localFp = fingerprint(normalizeNavForCloud(local));
  lastSyncedNavFp.set(uid, cloudFp);
  if (local.customized && localFp === cloudFp) return false;

  const saved = saveNavigationPreferences(uid, cloudSafe);
  if (saved && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('trackme:settings-summary'));
  }
  return saved;
}

export function syncHomeWidgetConfigToCloud(uid, config, { onError } = {}) {
  if (!uid || isPreviewMode() || state.uid !== uid) return Promise.resolve(false);
  const epoch = getAuthEpoch();
  const payload = normalizeHomeWidgets(config);
  const fp = fingerprint(payload);
  lastSyncedHwFp.set(uid, fp);
  migratedHwUids.add(uid);

  return enqueueWrite(`${uid}:${HW_DOC_ID}`, async () => {
    if (!isAuthEpochCurrent(epoch, uid)) return false;
    try {
      await recordRepository.replace(uid, 'settings', {
        ...payload,
        id: HW_DOC_ID,
        kind: HW_DOC_ID,
        schemaVersion: '1.0',
        updatedAt: new Date()
      });
      return true;
    } catch (err) {
      if (lastSyncedHwFp.get(uid) === fp) lastSyncedHwFp.delete(uid);
      if (isAuthEpochCurrent(epoch, uid)) {
        if (typeof onError === 'function') onError(err);
        else reportRuntimeError(err, { category: 'firebase', source: 'sync' });
      }
      return false;
    }
  });
}

export function resetHomeWidgetConfigInCloud(uid, { onError } = {}) {
  if (!uid || isPreviewMode() || state.uid !== uid) return Promise.resolve(false);
  const epoch = getAuthEpoch();
  lastSyncedHwFp.delete(uid);
  migratedHwUids.add(uid);

  return enqueueWrite(`${uid}:${HW_DOC_ID}`, async () => {
    if (!isAuthEpochCurrent(epoch, uid)) return false;
    try {
      await recordRepository.delete(uid, 'settings', HW_DOC_ID);
      return true;
    } catch (err) {
      if (isAuthEpochCurrent(epoch, uid)) {
        if (typeof onError === 'function') onError(err);
        else reportRuntimeError(err, { category: 'firebase', source: 'sync' });
      }
      return false;
    }
  });
}

export function applyCloudHomeWidgetConfig(uid, cloudDoc) {
  if (!uid || isPreviewMode() || state.uid !== uid || typeof localStorage === 'undefined') return false;
  let localRaw = null;
  try {
    const rawStr = localStorage.getItem(WIDGET_STORAGE_KEY + uid);
    if (rawStr) localRaw = JSON.parse(rawStr);
  } catch {
    localRaw = null;
  }

  if (!cloudDoc) {
    if (!migratedHwUids.has(uid)) {
      migratedHwUids.add(uid);
      if (localRaw && typeof localRaw === 'object') {
        void syncHomeWidgetConfigToCloud(uid, localRaw);
      }
    }
    return false;
  }

  migratedHwUids.add(uid);
  const cloudSafe = normalizeHomeWidgets(cloudDoc);
  const cloudFp = fingerprint(cloudSafe);
  if (lastSyncedHwFp.get(uid) === cloudFp) return false;

  const localFp = localRaw ? fingerprint(normalizeHomeWidgets(localRaw)) : '';
  lastSyncedHwFp.set(uid, cloudFp);
  if (localFp === cloudFp) return false;

  try {
    localStorage.setItem(WIDGET_STORAGE_KEY + uid, JSON.stringify(cloudSafe));
  } catch {
    return false;
  }
  state.homeWidgets = cloudSafe;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('trackme:home-widgets-change'));
    window.dispatchEvent(new Event('trackme:settings-summary'));
  }
  return true;
}
