import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';

// ค่า config ของ Firebase Web เป็นข้อมูลสาธารณะโดยออกแบบ — ความปลอดภัยอยู่ที่ Authentication + Firestore Rules
const DEFAULT_FIREBASE_CONFIG = Object.freeze({
  apiKey: 'AIzaSyAZoQyNdJLVj2MRlJ-M32FR1c9VTiFGdmM',
  authDomain: 'trackme-2829.firebaseapp.com',
  projectId: 'trackme-2829',
  storageBucket: 'trackme-2829.firebasestorage.app',
  messagingSenderId: '1001237166672',
  appId: '1:1001237166672:web:214382f55c26f7bc572f55'
});

const ENV_FIELD_MAP = [
  ['apiKey', 'VITE_FIREBASE_API_KEY', true],
  ['authDomain', 'VITE_FIREBASE_AUTH_DOMAIN', true],
  ['projectId', 'VITE_FIREBASE_PROJECT_ID', true],
  ['storageBucket', 'VITE_FIREBASE_STORAGE_BUCKET', false],
  ['messagingSenderId', 'VITE_FIREBASE_MESSAGING_SENDER_ID', false],
  ['appId', 'VITE_FIREBASE_APP_ID', true]
];

function isPlaceholderConfigValue(value) {
  return /^(YOUR_|REPLACE_|<[^>]+>|example|changeme)/i.test(String(value || '').trim());
}

export function resolveFirebaseConfig(env = import.meta.env || {}) {
  const source = env && typeof env === 'object' ? env : {};
  const isRequiredEnv = String(source.VITE_FIREBASE_REQUIRE_ENV || '').trim().toLowerCase() === 'true';

  const customValues = {};
  let hasAnyCustomValue = false;
  for (const [field, envKey] of ENV_FIELD_MAP) {
    const val = typeof source[envKey] === 'string' ? source[envKey].trim() : '';
    if (val) {
      hasAnyCustomValue = true;
      customValues[field] = val;
    }
  }

  // ใช้ค่าเริ่มต้นของโปรเจกต์เฉพาะกรณีไม่มี override ใด ๆ และไม่ได้บังคับ strict env
  if (!hasAnyCustomValue && !isRequiredEnv) {
    return {
      config: { ...DEFAULT_FIREBASE_CONFIG },
      isCustomEnv: false,
      isRequiredEnv: false,
      isValid: true,
      missingKeys: [],
      invalidKeys: [],
      error: null
    };
  }

  // เมื่อกำหนดค่า env เอง (เช่น staging) ห้ามผสมกับค่า fallback ของ production โดยเด็ดขาด
  const missingKeys = [];
  const invalidKeys = [];
  const config = {};
  for (const [field, envKey, required] of ENV_FIELD_MAP) {
    const val = customValues[field] || '';
    if (!val) {
      if (required) missingKeys.push(envKey);
      continue;
    }
    if (isPlaceholderConfigValue(val)) {
      invalidKeys.push(envKey);
      continue;
    }
    config[field] = val;
  }

  const isValid = missingKeys.length === 0 && invalidKeys.length === 0;
  let error = null;
  if (!isValid) {
    const parts = [];
    if (missingKeys.length) parts.push(`ขาดค่า: ${missingKeys.join(', ')}`);
    if (invalidKeys.length) parts.push(`ค่าตัวอย่างที่ยังไม่ตั้งค่า: ${invalidKeys.join(', ')}`);
    error = {
      code: 'auth/invalid-config',
      missingKeys,
      invalidKeys,
      message: `ตั้งค่า Firebase Environment ไม่ครบ (${parts.join(' · ')})`
    };
  }

  return {
    config: isValid ? config : null,
    isCustomEnv: hasAnyCustomValue,
    isRequiredEnv,
    isValid,
    missingKeys,
    invalidKeys,
    error
  };
}

const resolved = resolveFirebaseConfig();

let app = null;
let auth = null;
let provider = null;
let firebaseConfigError = resolved.error;

if (resolved.isValid && resolved.config) {
  try {
    app = initializeApp(resolved.config);
    auth = getAuth(app);
    provider = new GoogleAuthProvider();
    if (typeof provider?.setCustomParameters === 'function') {
      provider.setCustomParameters({ prompt: 'select_account' });
    }
  } catch (err) {
    app = null;
    auth = null;
    provider = null;
    firebaseConfigError = {
      code: err?.code || 'auth/invalid-config',
      message: err?.message || 'ไม่สามารถเริ่มต้นระบบยืนยันตัวตน Firebase ได้'
    };
  }
}

export { app, auth, provider, firebaseConfigError };
export const firebaseProjectId = resolved.config?.projectId || null;
export { COLLECTIONS } from './collections.js';
