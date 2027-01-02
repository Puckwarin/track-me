import { $, fmtDateTime } from './util.js';
import { reportRuntimeError } from './runtimeErrorMonitor.js';
import { isPreviewMode } from './preview.js';
import { state, getAuthEpoch, isAuthEpochCurrent } from './state.js';

const SYNC_LOG_KEY = 'trackme_sync_logs';
const MAX_SYNC_LOGS = 60;
const SUCCESS_COOLDOWN_MS = 60_000;
const ERROR_DEDUPE_MS = 3_000;

const SYNC_KEY_LABELS = {
  food: 'อาหาร (วันที่เลือก)',
  'food-today': 'อาหารวันนี้',
  period_records: 'รอบเดือน',
  body_records: 'น้ำหนัก · นอน/ก้าว',
  custom_foods: 'คลังอาหารของฉัน',
  symptom_records: 'อาการ',
  skin_records: 'ผิว & สกินแคร์',
  workout_records: 'การออกกำลังกาย',
  workout_templates: 'เทมเพลตออกกำลังกาย',
  lab_records: 'ผลตรวจแล็บ',
  expense_records: 'รายรับ-รายจ่าย',
  settings: 'การตั้งค่าและโปรไฟล์',
  network: 'การเชื่อมต่อเครือข่าย'
};

export function formatSyncKeyLabel(key = '') {
  const k = String(key || '').trim();
  if (!k) return 'ข้อมูลบัญชี';
  if (SYNC_KEY_LABELS[k]) return SYNC_KEY_LABELS[k];
  if (k.startsWith('care:')) return `สัตว์เลี้ยง (${k.slice(5)})`;
  if (k.startsWith('inventory:')) return `ของใช้ & สต๊อก (${k.slice(10)})`;
  return k;
}

function sanitizeSyncCode(err, online = true) {
  let raw = '';
  try {
    raw = typeof err?.code === 'string' ? err.code
      : typeof err?.name === 'string' && err.name !== 'Error' ? err.name
        : !online ? 'offline' : 'unknown';
  } catch {
    raw = !online ? 'offline' : 'unknown';
  }
  return /^[A-Za-z0-9_./-]{1,64}$/.test(raw) ? raw : 'unknown';
}

export function describeSyncError(err, online = (typeof navigator === 'undefined' || navigator.onLine)) {
  const code = sanitizeSyncCode(err, online);
  const lower = code.toLowerCase();
  let detail = 'ไม่สามารถซิงค์ข้อมูลกับเซิร์ฟเวอร์ได้';
  if (!online || lower === 'offline') {
    detail = 'อุปกรณ์ออฟไลน์ — ระบบจะซิงค์ให้อัตโนมัติเมื่อกลับมาออนไลน์';
  } else if (lower.includes('permission-denied')) {
    detail = 'ไม่มีสิทธิ์เข้าถึงข้อมูล (ตรวจสอบ Firestore Rules หรือบัญชีที่เข้าสู่ระบบ)';
  } else if (lower.includes('unauthenticated')) {
    detail = 'เซสชันหมดอายุหรือยังไม่ได้ยืนยันตัวตน — ลองออกจากระบบแล้วเข้าสู่ระบบใหม่';
  } else if (lower.includes('unavailable')) {
    detail = 'ติดต่อเซิร์ฟเวอร์ไม่ได้ชั่วคราว (เครือข่ายสะดุดหรือไฟร์วอลล์บล็อก)';
  } else if (lower.includes('deadline-exceeded') || lower.includes('aborted')) {
    detail = 'หมดเวลาเชื่อมต่อเซิร์ฟเวอร์หรือรายการถูกยกเลิกชั่วคราว';
  } else if (lower.includes('resource-exhausted')) {
    detail = 'ใช้งานเกินโควตาชั่วคราว — รอสักครู่แล้วระบบจะลองใหม่';
  } else if (lower.includes('failed-precondition')) {
    detail = 'โครงสร้างข้อมูลหรือ Index ในฐานข้อมูลยังไม่พร้อมใช้งาน';
  }
  return { code, detail };
}

function readStoredLogs() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(SYNC_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(item => item && Number.isFinite(Number(item.ts)) && ['success', 'error', 'offline'].includes(item.status))
      .slice(0, MAX_SYNC_LOGS);
  } catch {
    return [];
  }
}

function writeStoredLogs(logs) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SYNC_LOG_KEY, JSON.stringify(logs.slice(0, MAX_SYNC_LOGS)));
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

let logSeq = 0;
let syncLogs = readStoredLogs();
const keyHistoryState = new Map();

function notifySyncLogChange() {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('trackme:sync-log-change'));
  }
}

export function appendSyncLog({
  status = 'success',
  key = '',
  code = 'ok',
  detail = '',
  count = null,
  online = (typeof navigator === 'undefined' || navigator.onLine),
  ts = Date.now()
} = {}) {
  if (!['success', 'error', 'offline'].includes(status)) return null;
  const safeKey = String(key || '').slice(0, 64);
  const safeCode = /^[A-Za-z0-9_./-]{1,64}$/.test(String(code || '')) ? String(code) : 'unknown';
  const entry = {
    id: `${ts}-${++logSeq}`,
    ts,
    status,
    key: safeKey,
    label: formatSyncKeyLabel(safeKey),
    code: safeCode,
    detail: String(detail || '').slice(0, 200),
    count: Number.isFinite(Number(count)) ? Number(count) : null,
    online: Boolean(online)
  };
  syncLogs = [entry, ...syncLogs].slice(0, MAX_SYNC_LOGS);
  writeStoredLogs(syncLogs);
  notifySyncLogChange();
  return entry;
}

export function getSyncLogs() {
  return syncLogs.map(item => ({ ...item }));
}

export function clearSyncLogs() {
  syncLogs = [];
  keyHistoryState.clear();
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(SYNC_LOG_KEY);
  } catch {
    // Ignore storage errors
  }
  notifySyncLogChange();
}

export function getSyncDiagnostics() {
  const online = typeof navigator === 'undefined' || navigator.onLine;
  const pendingKeys = Object.entries(syncState.pending || {})
    .filter(([, pending]) => Boolean(pending))
    .map(([key]) => formatSyncKeyLabel(key));
  return {
    online,
    isPreview: isPreviewMode(),
    lastSync: syncState.lastSync || 0,
    activeListeners: unsubs.size,
    pendingKeys,
    error: syncState.error || null
  };
}

export function formatSyncLogsReport(logs = getSyncLogs(), diag = getSyncDiagnostics()) {
  const statusLabel = entry => (entry.status === 'success' ? 'SUCCESS' : entry.status === 'offline' ? 'OFFLINE' : 'ERROR');
  const header = [
    'Track Me Sync Diagnostic Report',
    `Generated: ${fmtDateTime(Date.now())}`,
    `Network: ${diag.online ? 'Online' : 'Offline'} | Preview: ${diag.isPreview ? 'Yes' : 'No'} | Listeners: ${diag.activeListeners}`,
    `Last server sync: ${diag.lastSync ? fmtDateTime(diag.lastSync) : 'Never'}`,
    diag.pendingKeys.length ? `Pending writes: ${diag.pendingKeys.join(', ')}` : 'Pending writes: None',
    diag.error ? `Active error: ${diag.error}` : 'Active error: None',
    '---'
  ];
  const rows = logs.length
    ? logs.map(item => {
        const countStr = item.count !== null ? ` (${item.count} รายการ)` : '';
        return `[${fmtDateTime(item.ts)}] [${statusLabel(item)}] ${item.label} (${item.code})${countStr}: ${item.detail}`;
      })
    : ['No sync events recorded.'];
  return [...header, ...rows].join('\n');
}

export const syncState = {
  pending: {},
  error: null,
  lastSync: Number((typeof localStorage !== 'undefined' ? localStorage.getItem('last_sync') : 0) || 0)
};
const unsubs = new Map();
const keyErrors = new Map();
const TRANSIENT_NETWORK_ERR_RE = /offline|unavailable|network|deadline-exceeded|aborted/;
let onSnapshotPromise;

function latestActiveSyncError() {
  let latest = null;
  for (const val of keyErrors.values()) latest = val;
  return latest;
}

function loadOnSnapshot() {
  if (!onSnapshotPromise) {
    onSnapshotPromise = import('firebase/firestore')
      .then(module => module.onSnapshot)
      .catch(error => {
        onSnapshotPromise = null;
        throw error;
      });
  }
  return onSnapshotPromise;
}

export function watch(key, q, cb, onError = null) {
  if (unsubs.has(key)) unsubs.get(key)();   // เปลี่ยน query ของ key เดิม (เช่น เปลี่ยนวันที่) ให้เลิกฟังอันเก่าก่อน
  let active = true;
  let unsubscribe;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const isCurrent = () => active && isAuthEpochCurrent(epoch, uid);
  const cancel = () => {
    active = false;
    unsubscribe?.();
    if (unsubs.get(key) === cancel) unsubs.delete(key);
  };
  unsubs.set(key, cancel);
  void loadOnSnapshot()
    .then(onSnapshot => {
      if (!isCurrent()) { cancel(); return; }
      unsubscribe = onSnapshot(q, { includeMetadataChanges: true }, snap => {
        if (!isCurrent()) { cancel(); return; }
        try {
          cb(snap.docs.map(d => ({ ...d.data(), id: d.id })));
        } finally {
          if (isCurrent()) reportSnapshot(key, snap);
        }
      }, err => {
        if (!isCurrent()) { cancel(); return; }
        onSyncError(err, key);
        if (typeof onError === 'function') onError(err);
      });
    })
    .catch(err => {
      if (isCurrent()) {
        onSyncError(err, key);
        if (typeof onError === 'function') onError(err);
      }
    });
  return cancel;
}
export function stopAll() {
  unsubs.forEach(u => u());
  unsubs.clear();
  keyErrors.clear();
  syncState.pending = {};
  syncState.error = null;
  keyHistoryState.clear();
}

function reportSnapshot(key, snap) {
  const m = snap.metadata;
  const now = Date.now();
  const prev = keyHistoryState.get(key) || { wasPending: false, hadError: false, loggedSuccessAt: 0 };
  syncState.pending[key] = m.hasPendingWrites;
  keyErrors.delete(key);
  syncState.error = latestActiveSyncError();
  if (m.hasPendingWrites) {
    keyHistoryState.set(key, { ...prev, wasPending: true });
  }
  // fromCache=false และไม่มีรายการรอเขียน = ข้อมูลตรงกับเซิร์ฟเวอร์จริง
  if (!m.fromCache && !m.hasPendingWrites) {
    syncState.lastSync = now;
    try { localStorage.setItem('last_sync', String(syncState.lastSync)); } catch (e) {}
    const shouldLog = prev.wasPending || prev.hadError || !prev.loggedSuccessAt || (now - prev.loggedSuccessAt >= SUCCESS_COOLDOWN_MS);
    if (shouldLog) {
      const code = prev.hadError ? 'recovered' : prev.wasPending ? 'pending-flushed' : 'ok';
      const detail = prev.hadError
        ? 'เชื่อมต่อและซิงค์ข้อมูลกลับมาสำเร็จ'
        : prev.wasPending
          ? 'บันทึกและซิงค์ข้อมูลที่ค้างส่งขึ้นเซิร์ฟเวอร์แล้ว'
          : 'ซิงค์ข้อมูลกับเซิร์ฟเวอร์สำเร็จ';
      appendSyncLog({
        status: 'success',
        key,
        code,
        detail,
        count: Array.isArray(snap.docs) ? snap.docs.length : null,
        ts: now
      });
      keyHistoryState.set(key, { wasPending: false, hadError: false, loggedSuccessAt: now });
    } else {
      keyHistoryState.set(key, { ...prev, wasPending: false, hadError: false });
    }
  }
  renderSyncStatus();
}

function onSyncError(err, key = '') {
  reportRuntimeError(err, { category: 'firebase', source: 'sync' });
  const online = typeof navigator === 'undefined' || navigator.onLine;
  const { code, detail } = describeSyncError(err, online);
  const errLabel = err?.code || err?.message || 'unknown';
  if (key) {
    keyErrors.delete(key);
    keyErrors.set(key, errLabel);
  }
  syncState.error = key ? latestActiveSyncError() : errLabel;
  const prev = keyHistoryState.get(key) || { wasPending: false, hadError: false, loggedSuccessAt: 0, lastErrorCode: '', lastErrorAt: 0 };
  const now = Date.now();
  const duplicateRecent = prev.lastErrorCode === code && (now - (prev.lastErrorAt || 0) < ERROR_DEDUPE_MS);
  if (!duplicateRecent) {
    appendSyncLog({ status: 'error', key, code, detail, online, ts: now });
  }
  keyHistoryState.set(key, { ...prev, hadError: true, lastErrorCode: code, lastErrorAt: now });
  renderSyncStatus();
}

export function syncLineText() {
  if (isPreviewMode()) {
    return 'โหมดดูตัวอย่าง (ข้อมูลจำลองบนเบราว์เซอร์ ไม่ได้ซิงค์กับ Firebase)';
  }
  const pending = Object.values(syncState.pending).some(Boolean);
  let t = syncState.lastSync ? `ซิงค์กับเซิร์ฟเวอร์ล่าสุด: ${fmtDateTime(syncState.lastSync)}` : 'ยังไม่เคยซิงค์กับเซิร์ฟเวอร์';
  if (!navigator.onLine) t += ' · ออฟไลน์ (แสดงข้อมูลที่จำไว้ในเครื่อง)';
  if (pending) t += ' · มีข้อมูลที่ยังรอซิงค์';
  return t;
}

export function renderSyncStatus() {
  const online = navigator.onLine;
  if (isPreviewMode()) {
    const dot = $('#sync-dot'), text = $('#sync-text');
    if (dot) dot.className = 'w-2 h-2 rounded-full bg-amber-400';
    if (text) text.textContent = 'โหมดตัวอย่าง';
    dot?.closest?.('.sync-pill')?.classList?.remove('hidden');
    $('#offline-banner')?.classList?.add('hidden');
    const line = $('#sum-sync');
    if (line) line.textContent = '🔄 ' + syncLineText();
    return;
  }
  const pending = Object.values(syncState.pending).some(Boolean);
  const offlineBanner = $('#offline-banner');
  if (offlineBanner) offlineBanner.classList.toggle('hidden', online);
  const dot = $('#sync-dot'), text = $('#sync-text');
  if (!dot || !text) return;
  let showHeaderPill = false;
  if (syncState.error) {
    dot.className = 'w-2 h-2 rounded-full bg-rose-400';
    text.textContent = 'เชื่อมต่อไม่ได้ (' + syncState.error + ')';
    showHeaderPill = true;
  } else if (!online) {
    dot.className = 'w-2 h-2 rounded-full bg-slate-300';
    text.textContent = pending ? 'ออฟไลน์ · รอซิงค์' : 'ออฟไลน์';
    showHeaderPill = true;
  } else if (pending) {
    dot.className = 'w-2 h-2 rounded-full bg-amber-400 animate-pulse';
    text.textContent = 'กำลังซิงค์...';
    showHeaderPill = false;
  } else if (!syncState.lastSync) {
    dot.className = 'w-2 h-2 rounded-full bg-amber-400';
    text.textContent = 'กำลังเชื่อมต่อ...';
    showHeaderPill = false;
  } else {
    dot.className = 'w-2 h-2 rounded-full bg-green-400';
    text.textContent = 'ซิงค์แล้ว';
    showHeaderPill = false;
  }
  dot.closest?.('.sync-pill')?.classList?.toggle('hidden', !showHeaderPill);
  const line = $('#sum-sync');
  if (line) line.textContent = '🔄 ' + syncLineText();
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('online', () => {
    for (const [k, msg] of [...keyErrors.entries()]) {
      if (TRANSIENT_NETWORK_ERR_RE.test(String(msg || '').toLowerCase())) {
        keyErrors.delete(k);
      }
    }
    const errText = String(syncState.error || '').toLowerCase();
    if (keyErrors.size > 0) {
      syncState.error = latestActiveSyncError();
    } else if (errText && TRANSIENT_NETWORK_ERR_RE.test(errText)) {
      syncState.error = null;
    }
    if (!isPreviewMode()) {
      appendSyncLog({
        status: 'success',
        key: 'network',
        code: 'online',
        detail: 'กลับมาออนไลน์แล้ว — ระบบกำลังตรวจสอบและซิงค์ข้อมูลที่ค้างอยู่',
        online: true
      });
    }
    renderSyncStatus();
  });
  window.addEventListener('offline', () => {
    if (!isPreviewMode()) {
      appendSyncLog({
        status: 'offline',
        key: 'network',
        code: 'offline',
        detail: 'อุปกรณ์ขาดการเชื่อมต่ออินเทอร์เน็ต — ข้อมูลใหม่จะรอซิงค์เมื่อกลับมาออนไลน์',
        online: false
      });
    }
    renderSyncStatus();
  });
}
