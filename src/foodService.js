import { doc, query, where } from 'firebase/firestore';
import { userCol } from './firestore.js';
import { createRecordRepository } from './repositories/recordRepository.js';
import { firestoreRecordStore } from './repositories/firestoreRecordStore.js';
import { watch } from './sync.js';
import { clearOverviewCacheForUid } from './overviewLogic.js';
import {
  getPreviewRecordsInRange, isPreviewMode, previewAddCustomFood, previewAddFood,
  previewDeleteCustomFood, previewDeleteFood, previewUpdateCustomFood, previewUpdateFood,
  registerPreviewFoodWatcher
} from './preview.js';
import { reportRuntimeError } from './runtimeErrorMonitor.js';

const recordRepository = createRecordRepository(firestoreRecordStore);
const V1_SCHEMA_VERSION = '1.0';

function isoTimestamp(value) {
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value.toDate === 'function') return value.toDate().toISOString();
  return value;
}

function toV1Payload(id, record) {
  const payload = { ...record, id, schemaVersion: V1_SCHEMA_VERSION };
  for (const field of ['createdAt', 'updatedAt']) {
    if (Object.hasOwn(payload, field)) payload[field] = isoTimestamp(payload[field]);
  }
  return payload;
}

function decodeFoodRecordsSafe(uid, records) {
  const decoded = [];
  for (const record of records) {
    try {
      decoded.push(recordRepository.decode(uid, 'food_records', record));
    } catch (error) {
      reportRuntimeError(error, { category: 'firebase', source: 'food_decode' });
    }
  }
  return decoded;
}

export function watchFoodRecords(uid, date, onRecords, onError = null) {
  if (isPreviewMode()) {
    return registerPreviewFoodWatcher(date, onRecords);
  }
  return watch(
    'food',
    query(userCol(uid, 'food_records'), where('date', '==', date)),
    records => onRecords(decodeFoodRecordsSafe(uid, records)),
    onError
  );
}

export async function getFoodRecordsInRange(uid, from, to) {
  if (isPreviewMode()) {
    const rows = getPreviewRecordsInRange('food_records', from, to);
    return { docs: rows.map(r => ({ id: r.id, data: () => ({ ...r }) })) };
  }
  if (typeof uid !== 'string' || !uid.trim()) {
    throw new Error('auth_required');
  }
  const rawRows = await firestoreRecordStore.list(uid, 'food_records', { from, to });
  const rows = decodeFoodRecordsSafe(uid, Array.isArray(rawRows) ? rawRows : []);
  return { docs: rows.map(record => ({ id: record.id, data: () => ({ ...record }) })) };
}

function notifyFoodOverviewChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('trackme:overview-refresh'));
}

export const addFoodRecord = async (uid, record) => {
  if (isPreviewMode()) return previewAddFood(record);
  clearOverviewCacheForUid(uid);
  const id = doc(userCol(uid, 'food_records')).id;
  await recordRepository.create(uid, 'food_records', toV1Payload(id, record));
  notifyFoodOverviewChanged();
  return { id };
};
export const updateFoodRecord = async (uid, id, updates) => {
  if (isPreviewMode()) return previewUpdateFood(id, updates);
  clearOverviewCacheForUid(uid);
  const res = await recordRepository.update(uid, 'food_records', id, toV1Payload(id, updates));
  notifyFoodOverviewChanged();
  return res;
};
export const deleteFoodRecord = async (uid, id) => {
  if (isPreviewMode()) return previewDeleteFood(id);
  clearOverviewCacheForUid(uid);
  const res = await recordRepository.delete(uid, 'food_records', id);
  notifyFoodOverviewChanged();
  return res;
};

export const addCustomFood = async (uid, record) => {
  if (isPreviewMode()) return previewAddCustomFood(record);
  const id = doc(userCol(uid, 'custom_foods')).id;
  await recordRepository.create(uid, 'custom_foods', toV1Payload(id, record));
  return { id };
};
export const updateCustomFood = (uid, id, updates) => isPreviewMode()
  ? previewUpdateCustomFood(id, updates)
  : recordRepository.update(uid, 'custom_foods', id, toV1Payload(id, updates));
export const deleteCustomFood = (uid, id) => isPreviewMode()
  ? previewDeleteCustomFood(id)
  : recordRepository.delete(uid, 'custom_foods', id);
