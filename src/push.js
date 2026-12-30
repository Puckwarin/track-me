import { state, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { isPreviewMode } from './preview.js';
import { getPeriodRemindDays } from './periodStats.js';
import { localDateStr, toast } from './util.js';

const VAPID_STORAGE_KEY = 'trackme-vapid-public';
const NOTIF_LEDGER_PREFIX = 'trackme_notif_ledger_v1:';
const MAX_LEDGER_ENTRIES = 120;
const MISSED_DIGEST_THRESHOLD = 2;

export const DEFAULT_NOTIFICATION_PREFS = Object.freeze({
  inAppEnabled: true,
  browserEnabled: false,
  preferredTime: '09:00',
  categories: Object.freeze({
    reminders: true,
    period: true,
    inventory: true,
    bills: true,
    workouts: true
  })
});

const previewPrefsByUid = new Map();
let schedulerStatus = {
  lastCheckedAt: null,
  status: 'idle',
  error: null,
  missedCount: 0,
  dueCount: 0,
  lastDispatchCount: 0
};

export function localTimeStr(date = new Date()) {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function normalizeNotificationPreferences(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const cats = src.categories && typeof src.categories === 'object' ? src.categories : {};
  const timeMatch = /^\d{2}:\d{2}$/.test(String(src.preferredTime || '').trim())
    ? String(src.preferredTime).trim()
    : DEFAULT_NOTIFICATION_PREFS.preferredTime;
  const [hh, mm] = timeMatch.split(':').map(Number);
  const safeTime = Number.isInteger(hh) && hh >= 0 && hh <= 23 && Number.isInteger(mm) && mm >= 0 && mm <= 59
    ? timeMatch
    : DEFAULT_NOTIFICATION_PREFS.preferredTime;
  return {
    inAppEnabled: src.inAppEnabled !== false,
    browserEnabled: src.browserEnabled === true,
    preferredTime: safeTime,
    categories: {
      reminders: cats.reminders !== false,
      period: cats.period !== false,
      inventory: cats.inventory !== false,
      bills: cats.bills !== false,
      workouts: cats.workouts !== false
    }
  };
}

export function getNotificationPermissionState(env = typeof window !== 'undefined' ? window : null) {
  const hasNotification = Boolean(env && 'Notification' in env && env.Notification);
  const permission = hasNotification ? (env.Notification.permission || 'default') : 'unsupported';
  const supported = Boolean(
    hasNotification
    && (typeof navigator !== 'undefined' ? ('serviceWorker' in navigator && 'PushManager' in env) : true)
  );
  if (!hasNotification) {
    return {
      permission: 'unsupported',
      supported: false,
      label: 'เบราว์เซอร์ไม่รองรับ',
      hint: 'เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือนบนอุปกรณ์ แต่ยังใช้งานแจ้งเตือนในแอปได้ตามปกติ',
      canRequest: false,
      tone: 'muted'
    };
  }
  if (permission === 'granted') {
    return {
      permission: 'granted',
      supported,
      label: 'อนุญาตแล้ว',
      hint: 'พร้อมแสดงการแจ้งเตือนเมื่อเปิดแอปไว้ และรองรับ Push รายวันหากตั้งค่าระบบไว้',
      canRequest: false,
      tone: 'ok'
    };
  }
  if (permission === 'denied') {
    return {
      permission: 'denied',
      supported,
      label: 'ถูกบล็อกในเบราว์เซอร์',
      hint: 'ไปที่การตั้งค่าเว็บไซต์ของเบราว์เซอร์ (รูปกุญแจหรือเมนูตั้งค่าใกล้แถบ URL) → การแจ้งเตือน → เปลี่ยนเป็นอนุญาต แล้วกลับมาที่หน้านี้',
      canRequest: false,
      tone: 'err'
    };
  }
  return {
    permission: 'default',
    supported,
    label: 'ยังไม่ได้ขออนุญาต',
    hint: 'กดปุ่มเปิดรับการแจ้งเตือนเมื่อคุณพร้อม ระบบจะไม่เด้งขอสิทธิ์อัตโนมัติ',
    canRequest: true,
    tone: 'warn'
  };
}

export async function requestBrowserNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission || 'default';
  }
}

export function getNotificationPreferences() {
  const uid = state.uid || '';
  if (isPreviewMode() && uid && previewPrefsByUid.has(uid)) {
    return normalizeNotificationPreferences(previewPrefsByUid.get(uid));
  }
  return normalizeNotificationPreferences(state.pushSettings?.preferences);
}

export function getNotificationSchedulerStatus() {
  return { ...schedulerStatus };
}

function sanitizeLedgerKey(uid = state.uid) {
  const clean = String(uid || '').trim();
  return clean ? `${NOTIF_LEDGER_PREFIX}${clean}` : '';
}

function readNotificationLedger(uid = state.uid) {
  const key = sanitizeLedgerKey(uid);
  if (!key || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(v => typeof v === 'string' && v.length > 0) : [];
  } catch {
    return [];
  }
}

function writeNotificationLedger(uid, entries) {
  const key = sanitizeLedgerKey(uid);
  if (!key || typeof localStorage === 'undefined') return;
  try {
    const trimmed = [...new Set(entries)].slice(-MAX_LEDGER_ENTRIES);
    localStorage.setItem(key, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function clearNotificationRuntimeState({ clearPreviewStorage = false, previewUid = '' } = {}) {
  schedulerStatus = {
    lastCheckedAt: null,
    status: 'idle',
    error: null,
    missedCount: 0,
    dueCount: 0,
    lastDispatchCount: 0
  };
  if (isPreviewMode() || clearPreviewStorage) {
    previewPrefsByUid.clear();
    if (previewUid && typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(`${NOTIF_LEDGER_PREFIX}${previewUid}`);
      } catch {}
    }
  }
}

registerAccountResetHook(({ isPreview }) => {
  clearNotificationRuntimeState({ clearPreviewStorage: Boolean(isPreview) });
});

export function isNotificationCategoryEnabled(item, prefs = getNotificationPreferences()) {
  const p = normalizeNotificationPreferences(prefs);
  const col = String(item?.col || '');
  const kind = String(item?.kind || '');
  if (col === 'period' || kind === 'period') return p.categories.period;
  if (col === 'tracked_products' || kind === 'exp' || kind === 'low') return p.categories.inventory;
  if (col === 'expense_recurring' || kind === 'bill') return p.categories.bills;
  if (col === 'workout_records' || kind === 'workout') return p.categories.workouts;
  return p.categories.reminders;
}

export function evaluateDueReminders({
  items = [],
  now = new Date(),
  prefs = getNotificationPreferences(),
  deliveredKeys = new Set()
} = {}) {
  const p = normalizeNotificationPreferences(prefs);
  const today = localDateStr(now);
  const nowTime = localTimeStr(now);
  const seen = deliveredKeys instanceof Set ? deliveredKeys : new Set(Array.isArray(deliveredKeys) ? deliveredKeys : []);
  const dueNow = [];
  const missed = [];

  for (const item of Array.isArray(items) ? items : []) {
    if (!item || item.done || item.paused) continue;
    const itemDate = String(item.date || item.nextDate || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(itemDate)) continue;
    if (item.dismissedFor && item.dismissedFor === itemDate) continue;
    if (!isNotificationCategoryEnabled(item, p)) continue;

    const rawTime = String(item.dueTime || '').trim();
    const hasDueTime = /^\d{2}:\d{2}$/.test(rawTime);
    const effectiveTime = hasDueTime ? rawTime : p.preferredTime;
    const uidKey = String(item.uidKey || `${item.col || 'rem'}:${item.id || item.label || 'item'}`);
    const ledgerKey = `${uidKey}:${itemDate}:${hasDueTime ? rawTime : 'allday'}`;
    if (seen.has(ledgerKey)) continue;

    if (itemDate < today) {
      missed.push({ ...item, ledgerKey, isMissed: true, isUntimed: !hasDueTime });
      continue;
    }
    if (itemDate === today && nowTime >= effectiveTime) {
      dueNow.push({ ...item, ledgerKey, isMissed: false, isUntimed: !hasDueTime });
    }
  }

  const allDue = [...missed, ...dueNow];
  let collapsedSummary = null;
  let toNotify = allDue;

  if (missed.length > 0 && allDue.length > 1) {
    collapsedSummary = {
      tag: `trackme-missed-digest-${today}`,
      title: 'Track Me · สรุปแจ้งเตือนที่ถึงกำหนด',
      body: `มี ${missed.length} รายการเลยกำหนด${dueNow.length ? ` และ ${dueNow.length} รายการวันนี้` : ''} แตะเพื่อตรวจสอบทั้งหมด`,
      count: allDue.length,
      missedCount: missed.length,
      dueTodayCount: dueNow.length,
      ledgerKeys: allDue.map(x => x.ledgerKey)
    };
    toNotify = [];
  } else if (allDue.length > MISSED_DIGEST_THRESHOLD) {
    collapsedSummary = {
      tag: `trackme-due-digest-${today}-${nowTime.replace(':', '')}`,
      title: 'Track Me · รายการที่ถึงกำหนดตอนนี้',
      body: `มี ${allDue.length} รายการรอจัดการ แตะเพื่อเปิดหน้าการแจ้งเตือน`,
      count: allDue.length,
      missedCount: missed.length,
      dueTodayCount: dueNow.length,
      ledgerKeys: allDue.map(x => x.ledgerKey)
    };
    toNotify = [];
  }

  return { dueNow, missed, toNotify, collapsedSummary };
}

async function dispatchBrowserAlert(title, opts) {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  if ('serviceWorker' in navigator) {
    const reg = await navigator.serviceWorker.getRegistration?.();
    if (reg?.showNotification) {
      await reg.showNotification(title, opts);
      return true;
    }
  }
  new Notification(title, opts);
  return true;
}

export async function checkAndDispatchForegroundReminders({ items = [], now = new Date() } = {}) {
  const uid = state.uid || '';
  const checkedAt = now.toISOString();
  if (!uid) {
    schedulerStatus = { lastCheckedAt: checkedAt, status: 'idle', error: null, missedCount: 0, dueCount: 0, lastDispatchCount: 0 };
    return { dispatched: 0, dueCount: 0, missedCount: 0, collapsed: false };
  }

  const prefs = getNotificationPreferences();
  const ledgerArr = readNotificationLedger(uid);
  const deliveredKeys = new Set(ledgerArr);
  const evaluated = evaluateDueReminders({ items, now, prefs, deliveredKeys });
  const dueCount = evaluated.dueNow.length + evaluated.missed.length;
  const missedCount = evaluated.missed.length;

  const canSendBrowser = Boolean(
    prefs.browserEnabled
    && typeof window !== 'undefined'
    && 'Notification' in window
    && Notification.permission === 'granted'
  );

  let dispatched = 0;
  let errorMsg = null;
  const hideDetails = getPushHideDetails();
  const nextLedger = [...ledgerArr];

  if (canSendBrowser && (evaluated.collapsedSummary || evaluated.toNotify.length > 0)) {
    try {
      if (evaluated.collapsedSummary) {
        const s = evaluated.collapsedSummary;
        const ok = await dispatchBrowserAlert(s.title, {
          body: s.body,
          icon: './icon-192.png',
          badge: './icon-192.png',
          tag: s.tag,
          data: { tab: 'notifications' }
        });
        if (ok) {
          dispatched = 1;
          nextLedger.push(...s.ledgerKeys);
          writeNotificationLedger(uid, nextLedger);
        }
      } else {
        for (const item of evaluated.toNotify) {
          const title = item.isMissed ? 'Track Me · รายการเลยกำหนด' : 'Track Me · ถึงกำหนดแล้ว';
          const body = hideDetails
            ? 'มี 1 รายการแจ้งเตือนรอตรวจสอบในแอป Track Me'
            : String(item.label || item.title || 'รายการแจ้งเตือน');
          const ok = await dispatchBrowserAlert(title, {
            body,
            icon: './icon-192.png',
            badge: './icon-192.png',
            tag: `trackme-rem-${item.ledgerKey}`,
            data: { tab: 'notifications' }
          });
          if (ok) {
            dispatched += 1;
            nextLedger.push(item.ledgerKey);
          }
        }
        if (dispatched > 0) writeNotificationLedger(uid, nextLedger);
      }
    } catch (err) {
      errorMsg = 'ไม่สามารถแสดงการแจ้งเตือนบนเบราว์เซอร์ได้ชั่วคราว';
      if (err?.message && !/stack/i.test(err.message)) {
        errorMsg = `แสดงแจ้งเตือนไม่สำเร็จ: ${String(err.message).slice(0, 120)}`;
      }
    }
  }

  const perm = typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported';
  const status = errorMsg
    ? 'error'
    : !prefs.inAppEnabled && !prefs.browserEnabled
      ? 'paused'
      : prefs.browserEnabled && perm === 'denied'
        ? 'blocked'
        : 'active';

  schedulerStatus = {
    lastCheckedAt: checkedAt,
    status,
    error: errorMsg,
    missedCount,
    dueCount,
    lastDispatchCount: dispatched
  };

  return {
    dispatched,
    dueCount,
    missedCount,
    collapsed: Boolean(evaluated.collapsedSummary),
    error: errorMsg
  };
}

let pushSettingsRuntimePromise;
function savePushSettings(settings, uid = state.uid, epoch = getAuthEpoch()) {
  if (!uid || isPreviewMode() || !isAuthEpochCurrent(epoch, uid)) {
    return Promise.reject(new Error('บัญชีเปลี่ยนระหว่างบันทึกการตั้งค่า Push กรุณาลองอีกครั้ง'));
  }
  if (!pushSettingsRuntimePromise) {
    pushSettingsRuntimePromise = Promise.all([
      import('./repositories/recordRepository.js'),
      import('./repositories/firestoreRecordStore.js')
    ]).then(([repoModule, storeModule]) => ({
      repository: repoModule.createRecordRepository(storeModule.firestoreRecordStore)
    }))
      .catch(error => {
        pushSettingsRuntimePromise = null;
        throw error;
      });
  }
  return pushSettingsRuntimePromise.then(({ repository }) => {
    if (!isAuthEpochCurrent(epoch, uid) || isPreviewMode()) {
      throw new Error('บัญชีเปลี่ยนระหว่างบันทึกการตั้งค่า Push กรุณาลองอีกครั้ง');
    }
    return repository.upsert(uid, 'settings', 'push', { ...settings, id: 'push', schemaVersion: '1.0' });
  });
}

export async function saveNotificationPreferences(patch = {}) {
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid) throw new Error('กรุณาเข้าสู่ระบบก่อนบันทึกการตั้งค่าแจ้งเตือน');
  const current = getNotificationPreferences();
  const merged = normalizeNotificationPreferences({
    ...current,
    ...patch,
    categories: {
      ...current.categories,
      ...(patch?.categories && typeof patch.categories === 'object' ? patch.categories : {})
    }
  });

  if (isPreviewMode()) {
    previewPrefsByUid.set(uid, merged);
    window.dispatchEvent(new Event('trackme:push-change'));
    return merged;
  }

  await savePushSettings({
    preferences: merged,
    updatedAt: new Date()
  }, uid, epoch);
  if (!isAuthEpochCurrent(epoch, uid)) {
    throw new Error('บัญชีเปลี่ยนระหว่างบันทึกการตั้งค่า กรุณาลองอีกครั้ง');
  }
  state.pushSettings = { ...(state.pushSettings || {}), id: 'push', preferences: merged };
  window.dispatchEvent(new Event('trackme:push-change'));
  return merged;
}

export function hasEnvVapidKey() {
  return Boolean((import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim());
}

export function getVapidPublicKey() {
  const envKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim();
  if (envKey) return envKey;
  return (localStorage.getItem(VAPID_STORAGE_KEY) || state.pushSettings?.vapidPublicKey || '').trim();
}

export function setVapidPublicKey(key) {
  const clean = String(key || '').trim();
  if (clean) localStorage.setItem(VAPID_STORAGE_KEY, clean);
  else localStorage.removeItem(VAPID_STORAGE_KEY);
}

export function isIosDevice() {
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  return /iphone|ipad|ipod/i.test(ua) || (/macintel/i.test(platform) && (navigator.maxTouchPoints || 0) > 1);
}

export function isStandalonePwa() {
  return window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
}

export function isPushSupported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

export async function getCurrentBrowserSubscription() {
  if (!isPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export function getPushHideDetails() {
  return state.pushSettings?.hideDetails !== false;
}

export async function setPushHideDetails(hide) {
  if (!state.uid || isPreviewMode()) throw new Error('กรุณาเข้าสู่ระบบด้วย Google ก่อนตั้งค่าการแจ้งเตือน');
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const next = Boolean(hide);
  const currentPrefs = getNotificationPreferences();
  await savePushSettings({
    hideDetails: next,
    preferences: currentPrefs,
    updatedAt: new Date()
  }, uid, epoch);
  if (isAuthEpochCurrent(epoch, uid)) {
    state.pushSettings = { ...(state.pushSettings || {}), id: 'push', hideDetails: next, preferences: currentPrefs };
    window.dispatchEvent(new Event('trackme:push-change'));
  }
  return next;
}

export async function getPushStatus() {
  const supported = isPushSupported();
  const permissionMeta = getNotificationPermissionState();
  const permission = permissionMeta.permission;
  const sub = await getCurrentBrowserSubscription();
  const savedSubs = Array.isArray(state.pushSettings?.subscriptions) ? state.pushSettings.subscriptions : [];
  const subscribedHere = Boolean(sub && savedSubs.some(s => s.endpoint === sub.endpoint) && state.pushSettings?.enabled !== false);
  return {
    supported,
    permission,
    permissionMeta,
    needsIosInstall: isIosDevice() && !isStandalonePwa(),
    hasVapidKey: Boolean(getVapidPublicKey()),
    subscribedHere,
    totalDevices: savedSubs.length,
    hideDetails: getPushHideDetails(),
    enabled: state.pushSettings?.enabled !== false && savedSubs.length > 0,
    preferences: getNotificationPreferences(),
    schedulerStatus: getNotificationSchedulerStatus()
  };
}

export async function enablePushNotifications(customVapidKey) {
  if (!state.uid || isPreviewMode()) throw new Error('กรุณาเข้าสู่ระบบด้วย Google ก่อนเปิดรับแจ้งเตือน');
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (isIosDevice() && !isStandalonePwa()) {
    throw new Error('บน iPhone/iPad ต้องกดปุ่ม แชร์ (Share) → เพิ่มไปยังหน้าจอโฮม (Add to Home Screen) แล้วเปิดจากไอคอนบนหน้าจอก่อนจึงจะรับ Push Notification ได้');
  }
  if (!isPushSupported()) {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับ Web Push Notification (ต้องเปิดผ่าน HTTPS และใช้เบราว์เซอร์ที่รองรับ)');
  }
  const key = (customVapidKey || getVapidPublicKey()).trim();
  if (!key) {
    throw new Error('ยังไม่ได้ตั้งค่า VAPID Public Key — ใส่ในหน้าตั้งค่า หรือเพิ่มใน GitHub Secrets แล้ว build ใหม่');
  }
  if (customVapidKey) setVapidPublicKey(key);

  const perm = await requestBrowserNotificationPermission();
  if (!isAuthEpochCurrent(epoch, uid) || isPreviewMode()) throw new Error('บัญชีเปลี่ยนระหว่างตั้งค่าการแจ้งเตือน กรุณาลองอีกครั้ง');
  if (perm !== 'granted') {
    throw new Error(perm === 'denied' ? 'การแจ้งเตือนถูกบล็อกอยู่ กรุณาไปเปิดอนุญาตในการตั้งค่าเว็บไซต์ของเบราว์เซอร์' : 'ยังไม่ได้อนุญาตการแจ้งเตือน');
  }

  const reg = await navigator.serviceWorker.ready;
  if (!isAuthEpochCurrent(epoch, uid) || isPreviewMode()) throw new Error('บัญชีเปลี่ยนระหว่างตั้งค่าการแจ้งเตือน กรุณาลองอีกครั้ง');
  let sub = await reg.pushManager.getSubscription();
  if (!isAuthEpochCurrent(epoch, uid) || isPreviewMode()) throw new Error('บัญชีเปลี่ยนระหว่างตั้งค่าการแจ้งเตือน กรุณาลองอีกครั้ง');
  let createdSubscription = false;
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key)
    });
    createdSubscription = true;
  }
  if (!isAuthEpochCurrent(epoch, uid) || isPreviewMode()) {
    if (createdSubscription) {
      try { await sub.unsubscribe(); } catch {}
    }
    throw new Error('บัญชีเปลี่ยนระหว่างตั้งค่าการแจ้งเตือน กรุณาลองอีกครั้ง');
  }
  const json = sub.toJSON();
  if (!json?.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error('ไม่สามารถสร้าง Push Subscription ได้ครบถ้วน');
  }

  const deviceRecord = {
    endpoint: json.endpoint,
    keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
    userAgent: (navigator.userAgent || '').slice(0, 120),
    updatedAt: new Date().toISOString()
  };

  const existing = Array.isArray(state.pushSettings?.subscriptions) ? state.pushSettings.subscriptions : [];
  const merged = [...existing.filter(s => s.endpoint !== deviceRecord.endpoint).slice(-8), deviceRecord];
  const nextPrefs = normalizeNotificationPreferences({ ...getNotificationPreferences(), browserEnabled: true });

  if (!isAuthEpochCurrent(epoch, uid) || isPreviewMode()) throw new Error('บัญชีเปลี่ยนระหว่างตั้งค่าการแจ้งเตือน กรุณาลองอีกครั้ง');
  await savePushSettings({
    enabled: true,
    hideDetails: state.pushSettings?.hideDetails !== false,
    periodRemindDays: getPeriodRemindDays(),
    preferences: nextPrefs,
    subscriptions: merged,
    updatedAt: new Date()
  }, uid, epoch);
  if (!isAuthEpochCurrent(epoch, uid)) throw new Error('บัญชีเปลี่ยนระหว่างตั้งค่าการแจ้งเตือน กรุณาลองอีกครั้ง');

  state.pushSettings = {
    ...(state.pushSettings || {}),
    id: 'push',
    enabled: true,
    preferences: nextPrefs,
    subscriptions: merged
  };
  window.dispatchEvent(new Event('trackme:push-change'));
  return deviceRecord;
}

export async function disablePushForThisDevice() {
  if (!state.uid || isPreviewMode()) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const sub = await getCurrentBrowserSubscription();
  if (!isAuthEpochCurrent(epoch, uid) || isPreviewMode()) return;
  const endpoint = sub?.endpoint || null;
  if (sub) {
    try { await sub.unsubscribe(); } catch {}
  }
  if (!isAuthEpochCurrent(epoch, uid) || isPreviewMode()) return;
  const existing = Array.isArray(state.pushSettings?.subscriptions) ? state.pushSettings.subscriptions : [];
  const remaining = endpoint ? existing.filter(s => s.endpoint !== endpoint) : existing;
  try {
    await savePushSettings({
      enabled: remaining.length > 0,
      subscriptions: remaining,
      updatedAt: new Date()
    }, uid, epoch);
    if (isAuthEpochCurrent(epoch, uid)) {
      state.pushSettings = { ...(state.pushSettings || {}), id: 'push', enabled: remaining.length > 0, subscriptions: remaining };
      window.dispatchEvent(new Event('trackme:push-change'));
    }
  } catch (err) {
    if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกการตั้งค่า Push ไม่สำเร็จ: ' + err.message, 'err');
  }
}

export function summarizeUserAgent(ua = '') {
  const s = String(ua || '');
  const os = /iphone|ipad|ipod/i.test(s)
    ? 'iPhone / iPad'
    : /android/i.test(s)
      ? 'Android'
      : /windows/i.test(s)
        ? 'Windows'
        : /macintosh|mac os/i.test(s)
          ? 'Mac'
          : 'อุปกรณ์';
  const browser = /edg\//i.test(s)
    ? 'Edge'
    : /firefox|fxios/i.test(s)
      ? 'Firefox'
      : /chrome|crios/i.test(s) && !/edg\//i.test(s)
        ? 'Chrome'
        : /safari/i.test(s)
          ? 'Safari'
          : 'Browser';
  return `${os} · ${browser}`;
}

export function getRegisteredPushDevices(currentEndpoint = null) {
  const subs = Array.isArray(state.pushSettings?.subscriptions) ? state.pushSettings.subscriptions : [];
  return subs
    .filter(s => s && typeof s.endpoint === 'string' && s.endpoint.trim())
    .map((s, idx) => {
      const ep = s.endpoint.trim();
      const tail = ep.slice(-8);
      return {
        index: idx,
        endpoint: ep,
        shortId: tail ? `…${tail}` : `#${idx + 1}`,
        label: summarizeUserAgent(s.userAgent),
        userAgent: String(s.userAgent || ''),
        updatedAt: s.updatedAt || null,
        isCurrentDevice: Boolean(currentEndpoint && ep === currentEndpoint)
      };
    });
}

export async function clearCurrentDeviceNotifications() {
  const uid = state.uid || '';
  if (!uid) throw new Error('กรุณาเข้าสู่ระบบก่อนล้างแจ้งเตือนบนอุปกรณ์');
  let closedCount = 0;
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration?.();
      if (reg?.getNotifications) {
        const active = await reg.getNotifications();
        for (const notif of active || []) {
          try {
            notif?.close?.();
            closedCount += 1;
          } catch {}
        }
      }
    } catch {
      // Ignore browser SW tray access issues; ledger still resets cleanly
    }
  }

  const key = sanitizeLedgerKey(uid);
  let clearedLedger = false;
  if (key && typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(key);
      clearedLedger = true;
    } catch {}
  }

  schedulerStatus = {
    ...schedulerStatus,
    error: null,
    lastDispatchCount: 0
  };
  return { closedCount, clearedLedger };
}

export async function clearPushDeviceRegistration({ scope = 'current', endpoints = [] } = {}) {
  if (!state.uid || isPreviewMode()) {
    throw new Error('กรุณาเข้าสู่ระบบด้วย Google ก่อนจัดการอุปกรณ์ Push');
  }
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!isAuthEpochCurrent(epoch, uid)) {
    throw new Error('บัญชีเปลี่ยนระหว่างจัดการอุปกรณ์ กรุณาลองอีกครั้ง');
  }

  const existing = Array.isArray(state.pushSettings?.subscriptions) ? state.pushSettings.subscriptions : [];
  const validEndpoints = new Set(existing.map(s => s?.endpoint).filter(Boolean));
  const sub = await getCurrentBrowserSubscription();
  if (!isAuthEpochCurrent(epoch, uid) || isPreviewMode()) {
    throw new Error('บัญชีเปลี่ยนระหว่างจัดการอุปกรณ์ กรุณาลองอีกครั้ง');
  }

  const targetEndpoints = new Set();
  if (scope === 'current') {
    if (sub?.endpoint && validEndpoints.has(sub.endpoint)) {
      targetEndpoints.add(sub.endpoint);
    } else if (!sub) {
      throw new Error('ไม่พบการลงทะเบียน Push ของอุปกรณ์นี้');
    }
  } else if (scope === 'selected') {
    for (const ep of Array.isArray(endpoints) ? endpoints : []) {
      if (typeof ep === 'string' && validEndpoints.has(ep)) targetEndpoints.add(ep);
    }
    if (!targetEndpoints.size) {
      throw new Error('กรุณาเลือกอุปกรณ์ที่ต้องการล้างการลงทะเบียน');
    }
  } else if (scope === 'all') {
    for (const ep of validEndpoints) targetEndpoints.add(ep);
    if (!targetEndpoints.size && !sub) {
      throw new Error('ยังไม่มีอุปกรณ์ที่ลงทะเบียนรับ Push');
    }
  } else {
    throw new Error('รูปแบบการล้างอุปกรณ์ไม่ถูกต้อง');
  }

  let unsubscribedLocal = false;
  if (sub && (scope === 'all' || scope === 'current' || (sub.endpoint && targetEndpoints.has(sub.endpoint)))) {
    try {
      await sub.unsubscribe();
      unsubscribedLocal = true;
    } catch {}
  }

  if (!isAuthEpochCurrent(epoch, uid) || isPreviewMode()) {
    throw new Error('บัญชีเปลี่ยนระหว่างจัดการอุปกรณ์ กรุณาลองอีกครั้ง');
  }

  const remaining = existing.filter(s => !targetEndpoints.has(s?.endpoint));
  const nextEnabled = remaining.length > 0;
  if (targetEndpoints.size > 0 || existing.length !== remaining.length) {
    await savePushSettings({
      enabled: nextEnabled,
      subscriptions: remaining,
      updatedAt: new Date()
    }, uid, epoch);
    if (!isAuthEpochCurrent(epoch, uid)) {
      throw new Error('บัญชีเปลี่ยนระหว่างจัดการอุปกรณ์ กรุณาลองอีกครั้ง');
    }
    state.pushSettings = {
      ...(state.pushSettings || {}),
      id: 'push',
      enabled: nextEnabled,
      subscriptions: remaining
    };
    window.dispatchEvent(new Event('trackme:push-change'));
  }

  return {
    removedCount: targetEndpoints.size,
    remainingCount: remaining.length,
    unsubscribedLocal
  };
}

export async function syncPeriodRemindToPush() {
  if (!state.uid || isPreviewMode() || !state.pushSettings?.subscriptions?.length) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  void savePushSettings({
    periodRemindDays: getPeriodRemindDays(),
    updatedAt: new Date()
  }, uid, epoch).catch(err => {
    if (isAuthEpochCurrent(epoch, uid)) toast('ซิงก์การตั้งค่าแจ้งเตือน Push ไม่สำเร็จ: ' + err.message, 'err');
  });
}

export async function sendTestLocalNotification() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือนบนอุปกรณ์');
  }
  if (Notification.permission === 'denied') {
    throw new Error('การแจ้งเตือนถูกบล็อกอยู่ — กรุณาเปิดอนุญาตในการตั้งค่าเว็บไซต์ของเบราว์เซอร์ก่อนทดสอบ');
  }
  if (Notification.permission !== 'granted') {
    throw new Error('ยังไม่ได้อนุญาตการแจ้งเตือน — กรุณากด “เปิดรับการแจ้งเตือน” ก่อนทดสอบ');
  }
  const title = 'Track Me · ทดสอบแจ้งเตือน';
  const opts = {
    body: 'การแจ้งเตือนบนเบราว์เซอร์ทำงานปกติ (ไม่สร้างรายการแจ้งเตือนจริง) ✨',
    icon: './icon-192.png',
    badge: './icon-192.png',
    tag: 'trackme-test'
  };
  try {
    const ok = await dispatchBrowserAlert(title, opts);
    if (!ok) throw new Error('ไม่สามารถแสดงการแจ้งเตือนบนเบราว์เซอร์นี้ได้');
  } catch (err) {
    throw new Error(err?.message || 'ส่งการแจ้งเตือนทดสอบไม่สำเร็จ กรุณาตรวจสอบสิทธิ์ของเบราว์เซอร์');
  }
}
