import { registerAccountResetHook } from './state.js';
import { canonicalImportValue } from './batch.js';
import { SANITIZERS } from './schema.js';

// ARCHIVED: the Room Code migration UI is intentionally not executable. It remains
// as historical planning/reference code and must not regain direct legacy-root access.
let rootEl = null;

export function resetMigrateState() {
  if (rootEl) {
    rootEl.innerHTML = '';
  }
  rootEl = null;
}

registerAccountResetHook(resetMigrateState);

export function normalizeLegacyRecordForComparison(collectionName, rawData, sanitizers = SANITIZERS) {
  if (!rawData || typeof rawData !== 'object') return canonicalImportValue(rawData);
  const sanitizer = sanitizers?.[collectionName];
  const sanitized = typeof sanitizer === 'function' ? sanitizer(rawData) : null;
  return canonicalImportValue(sanitized || rawData, { omitKeys: ['id', 'createdAt', 'updatedAt'] });
}

export function planLegacyRoomMigration(rows = [], existingByKey = new Map(), sanitizers = SANITIZERS) {
  const toWrite = [];
  const toSkipExisting = [];
  const collisions = [];

  for (const row of rows) {
    const key = `${row.c}/${row.id}`;
    const existing = existingByKey instanceof Map ? existingByKey.get(key) : existingByKey?.[key];
    if (!existing) {
      toWrite.push(row);
      continue;
    }

    const incomingComparable = JSON.stringify(normalizeLegacyRecordForComparison(row.c, row.data, sanitizers));
    const existingComparable = JSON.stringify(normalizeLegacyRecordForComparison(row.c, existing, sanitizers));
    if (incomingComparable === existingComparable) {
      toSkipExisting.push(row);
    } else {
      collisions.push({ ...row, existing });
    }
  }

  return { toWrite, toSkipExisting, collisions };
}

export function mountMigrate(el) {
  rootEl = el;
  el.innerHTML = `
    <div class="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
      <strong>การย้ายข้อมูลแบบ Room Code ถูกระงับ</strong>
      <p class="mt-1">เส้นทาง legacy root นี้ถูกเก็บไว้เพื่อประวัติเท่านั้น และไม่มีการอ่านหรือเขียนข้อมูลในตัวแอป</p>
    </div>`;
}
