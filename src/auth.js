import {
  onAuthStateChanged,
  signInWithPopup,
  reauthenticateWithPopup,
  getRedirectResult,
  signOut
} from 'firebase/auth';
import * as firebaseClient from './firebase.js';
import { state, emit, bumpAuthEpoch, getAuthEpoch, isAuthEpochCurrent, resetCoreState } from './state.js';
import { $, toast, confirmDialog } from './util.js';
import { clearSummaryCache } from './summary.js';
import { hasDevicePin, showDeviceLock, removeDevicePin } from './local-lock.js';
import { reportRuntimeError, setRuntimeErrorUser } from './runtimeErrorMonitor.js';
import { quarantineLegacyGlobalKeys } from './storageIsolation.js';
import {
  PREVIEW_UID, PREVIEW_USER, clearPreviewStorage, initPreviewStore, isPreviewMode, resetPreviewStore
} from './preview.js';

let signedInUser = null;
let signInInFlight = false;
let signOutInFlight = false;
let unsubAuthState = null;
let boundPreviewBtn = null;
let boundGoogleBtn = null;

const CANCELLATION_CODES = new Set([
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request'
]);

export function formatAuthErrorMessage(err) {
  const code = err?.code || '';
  if (CANCELLATION_CODES.has(code)) return '';
  const map = {
    'auth/popup-blocked': 'เบราว์เซอร์บล็อกหน้าต่างล็อกอิน — อนุญาต pop-up แล้วลองใหม่',
    'auth/unauthorized-domain': 'โดเมนนี้ยังไม่ได้เพิ่มใน Firebase → Authentication → Settings → Authorized domains (ดู docs/SETUP.md)',
    'auth/operation-not-allowed': 'ยังไม่ได้เปิด Google Sign-in ใน Firebase Console (ดู docs/SETUP.md)',
    'auth/configuration-not-found': 'ยังไม่ได้เปิดใช้งาน Authentication หรือ Google Provider ใน Firebase project นี้ (ดู docs/SETUP.md)',
    'auth/network-request-failed': 'ไม่มีอินเทอร์เน็ต — ล็อกอินครั้งแรกต้องออนไลน์',
    'auth/invalid-api-key': 'ยังไม่ได้ตั้งค่า Firebase API Key หรือคีย์ไม่ถูกต้อง',
    'auth/invalid-config': err?.message || 'การตั้งค่า Firebase / OAuth ยังไม่ครบถ้วน',
    'auth/user-disabled': 'บัญชีนี้ถูกปิดใช้งานใน Firebase Authentication',
    'auth/account-exists-with-different-credential': 'อีเมลนี้ผูกกับวิธีเข้าสู่ระบบอื่นไว้แล้ว',
    'auth/too-many-requests': 'ลองเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่'
  };
  return map[code] ?? ('ล็อกอินไม่สำเร็จ: ' + (code || err?.message || 'unknown-error'));
}

function setLoginError(message = '') {
  const el = $('#login-error');
  if (el) el.textContent = message;
}

function clearLocalSessionToLogin({ emitAuthNull = true } = {}) {
  const previousUid = state.uid;
  bumpAuthEpoch();
  quarantineLegacyGlobalKeys();
  if (previousUid) clearSummaryCache(previousUid);
  resetCoreState();
  setRuntimeErrorUser(null, getAuthEpoch());
  signedInUser = null;
  state.isPreview = false;
  state.user = null;
  state.uid = null;
  $('#app-lock')?.classList.add('hidden');
  $('#login-screen')?.classList.remove('hidden');
  $('#app-shell')?.classList.add('hidden');
  if (emitAuthNull) emit('auth', null);
}

async function resetPinWithGoogle(user) {
  const auth = firebaseClient.auth;
  const provider = firebaseClient.provider;
  if (!auth || !provider || !user) {
    throw new Error('ระบบยืนยันตัวตน Firebase ยังไม่พร้อมใช้งาน');
  }
  const epoch = getAuthEpoch();
  await reauthenticateWithPopup(user, provider);
  if (!isAuthEpochCurrent(epoch, user.uid) || isPreviewMode()) return;
  removeDevicePin(user.uid);
  bumpAuthEpoch();
  setRuntimeErrorUser(user.uid, getAuthEpoch());
  $('#app-lock')?.classList.add('hidden');
  $('#app-shell')?.classList.remove('hidden');
  emit('auth', user);
}

export function lockCurrentApp() {
  if (!signedInUser || isPreviewMode() || !hasDevicePin(signedInUser.uid)) return;
  const user = signedInUser;
  const lockEpoch = getAuthEpoch();
  showDeviceLock(
    user.uid,
    () => {
      if (!isAuthEpochCurrent(lockEpoch, user.uid) || isPreviewMode()) return;
      bumpAuthEpoch();
      setRuntimeErrorUser(user.uid, getAuthEpoch());
      $('#app-shell')?.classList.remove('hidden');
      emit('auth', user);
    },
    signOutUser,
    () => resetPinWithGoogle(user)
  );
}

export function enterPreviewMode() {
  const previousUid = state.uid;
  const hadSignedInUser = Boolean(signedInUser || (previousUid && previousUid !== PREVIEW_UID));
  bumpAuthEpoch();
  quarantineLegacyGlobalKeys();
  setRuntimeErrorUser(null, getAuthEpoch());
  clearSummaryCache(previousUid);
  resetCoreState();
  clearPreviewStorage();
  initPreviewStore();
  signedInUser = null;
  state.isPreview = true;
  state.user = PREVIEW_USER;
  state.uid = PREVIEW_UID;
  setLoginError('');
  $('#app-lock')?.classList.add('hidden');
  $('#login-screen')?.classList.add('hidden');
  $('#app-shell')?.classList.remove('hidden');
  emit('auth', PREVIEW_USER);
  if (hadSignedInUser && firebaseClient.auth?.currentUser) {
    void signOut(firebaseClient.auth).catch(err => {
      reportRuntimeError(err, { category: 'firebase', source: 'auth' });
    });
  }
}

export function exitPreviewMode() {
  if (!isPreviewMode()) return;
  const previousUid = state.uid || PREVIEW_UID;
  bumpAuthEpoch();
  clearSummaryCache(previousUid);
  clearPreviewStorage();
  resetPreviewStore();
  resetCoreState();
  state.isPreview = false;
  state.user = null;
  state.uid = null;
  setRuntimeErrorUser(null, getAuthEpoch());
  setLoginError('');
  $('#app-lock')?.classList.add('hidden');
  $('#app-shell')?.classList.add('hidden');
  $('#login-screen')?.classList.remove('hidden');
  emit('auth', null);
}

export async function signInWithGoogle() {
  if (isPreviewMode() || signInInFlight) return false;
  setLoginError('');
  const auth = firebaseClient.auth;
  const provider = firebaseClient.provider;
  const configError = firebaseClient.firebaseConfigError;
  if (configError || !auth || !provider) {
    setLoginError(formatAuthErrorMessage(configError || { code: 'auth/invalid-config' }));
    return false;
  }

  const googleBtn = $('#btn-google');
  signInInFlight = true;
  if (googleBtn && 'disabled' in googleBtn) googleBtn.disabled = true;
  try {
    await signInWithPopup(auth, provider);
    return true;
  } catch (e) {
    if (!CANCELLATION_CODES.has(e?.code)) {
      reportRuntimeError(e, { category: 'firebase', source: 'auth' });
    }
    setLoginError(formatAuthErrorMessage(e));
    return false;
  } finally {
    signInInFlight = false;
    if (googleBtn && 'disabled' in googleBtn) googleBtn.disabled = false;
  }
}

export function initAuth() {
  unsubAuthState?.();
  unsubAuthState = null;
  signInInFlight = false;
  signOutInFlight = false;

  quarantineLegacyGlobalKeys();

  const previewBtn = $('#btn-preview');
  if (previewBtn && boundPreviewBtn !== previewBtn) {
    boundPreviewBtn = previewBtn;
    previewBtn.addEventListener('click', enterPreviewMode);
  }

  const googleBtn = $('#btn-google');
  if (googleBtn && boundGoogleBtn !== googleBtn) {
    boundGoogleBtn = googleBtn;
    googleBtn.addEventListener('click', () => { void signInWithGoogle(); });
  }

  const auth = firebaseClient.auth;
  if (!auth) {
    if (!isPreviewMode()) {
      clearLocalSessionToLogin({ emitAuthNull: false });
      if (firebaseClient.firebaseConfigError) {
        setLoginError(formatAuthErrorMessage(firebaseClient.firebaseConfigError));
      }
    }
    return () => {};
  }

  const initEpoch = getAuthEpoch();
  if (typeof getRedirectResult === 'function') {
    void Promise.resolve(getRedirectResult(auth)).catch(e => {
      if (isPreviewMode() || getAuthEpoch() !== initEpoch) return;
      if (!CANCELLATION_CODES.has(e?.code)) {
        reportRuntimeError(e, { category: 'firebase', source: 'auth' });
      }
      setLoginError(formatAuthErrorMessage(e));
    });
  }

  // Firebase เก็บ session ในเครื่อง → เปิดแอปตอนออฟไลน์ก็ยังถือว่าล็อกอินอยู่
  unsubAuthState = onAuthStateChanged(auth, user => {
    // โหมดดูตัวอย่างต้องแยกขาดจาก auth event พื้นหลัง (เช่น session เก่าฟื้นตัวช้า หรือ signOut กำลังรัน)
    if (state.isPreview) return;

    const previousUid = state.uid;
    bumpAuthEpoch();
    quarantineLegacyGlobalKeys();
    if (previousUid && (!user || previousUid !== user.uid)) {
      clearSummaryCache(previousUid);
    }
    if (user) {
      clearSummaryCache(PREVIEW_UID);
      clearPreviewStorage();
      resetPreviewStore();
      state.isPreview = false;
      setLoginError('');
    }
    resetCoreState();
    setRuntimeErrorUser(user?.uid || null, getAuthEpoch());
    signedInUser = user;
    state.user = user;
    state.uid = user ? user.uid : null;
    if (!user) {
      $('#app-lock')?.classList.add('hidden');
      $('#login-screen')?.classList.remove('hidden');
      $('#app-shell')?.classList.add('hidden');
      emit('auth', null);
      return;
    }
    $('#login-screen')?.classList.add('hidden');
    if (hasDevicePin(user.uid)) {
      const lockEpoch = getAuthEpoch();
      const unlock = () => {
        if (!isAuthEpochCurrent(lockEpoch, user.uid) || isPreviewMode()) return;
        bumpAuthEpoch();
        setRuntimeErrorUser(user.uid, getAuthEpoch());
        $('#app-shell')?.classList.remove('hidden');
        emit('auth', user);
      };
      $('#app-shell')?.classList.add('hidden');
      showDeviceLock(user.uid, unlock, signOutUser, () => resetPinWithGoogle(user));
      return;
    }
    $('#app-lock')?.classList.add('hidden');
    $('#app-shell')?.classList.remove('hidden');
    emit('auth', user);
  }, error => {
    reportRuntimeError(error, { category: 'firebase', source: 'auth' });
    if (!state.uid && !isPreviewMode()) {
      setLoginError(formatAuthErrorMessage(error));
    }
  });

  return () => {
    unsubAuthState?.();
    unsubAuthState = null;
  };
}

export async function signOutUser() {
  if (isPreviewMode()) {
    exitPreviewMode();
    return;
  }
  if (signOutInFlight) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  signOutInFlight = true;
  try {
    const ok = await confirmDialog({
      title: 'ออกจากระบบ?',
      message: 'ต้องการออกจากระบบบัญชีนี้ใช่หรือไม่?',
      confirmText: 'ออกจากระบบ',
      cancelText: 'ยกเลิก',
      danger: true
    });
    if (!ok || !isAuthEpochCurrent(epoch, uid) || isPreviewMode()) return;
    clearSummaryCache(uid);
    const auth = firebaseClient.auth;
    if (!auth) {
      clearLocalSessionToLogin();
      return;
    }
    await signOut(auth);
  } catch (e) {
    if (isAuthEpochCurrent(epoch, uid)) {
      reportRuntimeError(e, { category: 'firebase', source: 'auth' });
      toast(e?.message || 'ออกจากระบบไม่สำเร็จ', 'err');
    }
  } finally {
    signOutInFlight = false;
  }
}
