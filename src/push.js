import { state, getAuthEpoch, isAuthEpochCurrent } from './state.js';
import { isPreviewMode } from './preview.js';
import { getPeriodRemindDays } from './periodStats.js';
import { toast } from './util.js';

const VAPID_STORAGE_KEY = 'trackme-vapid-public';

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
  } catch (e) {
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
  void savePushSettings({
    hideDetails: next,
    updatedAt: new Date()
  }, uid, epoch).then(() => {
    if (isAuthEpochCurrent(epoch, uid)) window.dispatchEvent(new Event('trackme:push-change'));
  }).catch(err => {
    if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกการตั้งค่า Push ไม่สำเร็จ: ' + err.message, 'err');
  });
  return next;
}

export async function getPushStatus() {
  const supported = isPushSupported();
  const permission = 'Notification' in window ? Notification.permission : 'unsupported';
  const sub = await getCurrentBrowserSubscription();
  const savedSubs = Array.isArray(state.pushSettings?.subscriptions) ? state.pushSettings.subscriptions : [];
  const subscribedHere = Boolean(sub && savedSubs.some(s => s.endpoint === sub.endpoint) && state.pushSettings?.enabled !== false);
  return {
    supported,
    permission,
    needsIosInstall: isIosDevice() && !isStandalonePwa(),
    hasVapidKey: Boolean(getVapidPublicKey()),
    subscribedHere,
    totalDevices: savedSubs.length,
    hideDetails: getPushHideDetails(),
    enabled: state.pushSettings?.enabled !== false && savedSubs.length > 0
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

  const perm = await Notification.requestPermission();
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
      try { await sub.unsubscribe(); } catch (e) {}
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

  if (!isAuthEpochCurrent(epoch, uid) || isPreviewMode()) throw new Error('บัญชีเปลี่ยนระหว่างตั้งค่าการแจ้งเตือน กรุณาลองอีกครั้ง');
  await savePushSettings({
    enabled: true,
    hideDetails: state.pushSettings?.hideDetails !== false,
    periodRemindDays: getPeriodRemindDays(),
    subscriptions: merged,
    updatedAt: new Date()
  }, uid, epoch);
  if (!isAuthEpochCurrent(epoch, uid)) throw new Error('บัญชีเปลี่ยนระหว่างตั้งค่าการแจ้งเตือน กรุณาลองอีกครั้ง');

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
    try { await sub.unsubscribe(); } catch (e) {}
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
    if (isAuthEpochCurrent(epoch, uid)) window.dispatchEvent(new Event('trackme:push-change'));
  } catch (err) {
    if (isAuthEpochCurrent(epoch, uid)) toast('บันทึกการตั้งค่า Push ไม่สำเร็จ: ' + err.message, 'err');
  }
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
  if (!('Notification' in window)) throw new Error('เบราว์เซอร์ไม่รองรับการแจ้งเตือน');
  if (Notification.permission !== 'granted') {
    const p = await Notification.requestPermission();
    if (p !== 'granted') throw new Error('ยังไม่ได้รับอนุญาตให้แสดงแจ้งเตือน');
  }
  const title = 'Track Me · ทดสอบแจ้งเตือน';
  const opts = {
    body: 'พร้อมส่งแจ้งเตือน Planner และรายการครบกำหนดเวลา 12:15 น. แล้ว ✨',
    icon: './icon-192.png',
    badge: './icon-192.png',
    tag: 'trackme-test'
  };
  if ('serviceWorker' in navigator) {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg) {
      await reg.showNotification(title, opts);
      return;
    }
  }
  new Notification(title, opts);
}
