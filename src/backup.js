import { getDocs, writeBatch } from 'firebase/firestore';
import { db, userCol, userDoc } from './firestore.js';
import { state, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { guardPreviewWrite } from './preview.js';
import { $, esc, localDateStr, downloadFile, toast, confirmDialog } from './util.js';
import { SANITIZERS, COLLECTION_LABELS, docIdFor, isSensitivePushSettingsDoc, isLegacyExpenseMonthDoc } from './schema.js';
import { iconSvg } from './icons.js';
import { SessionTransitionError, isSessionTransitionError, createSubmitLock } from './batch.js';
import { COLLECTIONS } from './collections.js';
import { previewBackupRestore } from './migration/backupRestore.js';
import { createApprovedRestorePlan, executeApprovedRestorePlan, previewRowCount } from './migration/restorePlan.js';

const backupSubmitLock = createSubmitLock();

export const BACKUP_APP = 'Track Me';
export const BACKUP_VERSION = '4.8.0';
export const MAX_BACKUP_FILE_BYTES = 20 * 1024 * 1024;
export const RESTORE_BATCH_LIMIT = 400;

export const toPlain = v => (v && typeof v.toDate === 'function' ? v.toDate().toISOString() : v);
let parsed = null;
let rootEl = null;

export function resetBackupState() {
  parsed = null;
  if (rootEl) {
    const box = $('#bk-preview', rootEl);
    if (box) {
      box.classList.add('hidden');
      box.innerHTML = '';
    }
  }
}

registerAccountResetHook(resetBackupState);

export async function collectBackupData(uid, cols, fetchCollectionDocs = c => getDocs(userCol(uid, c))) {
  const out = {};
  const legacyFallbackExpenses = [];
  for (const c of cols) {
    const snap = await fetchCollectionDocs(c);
    if (c === 'settings') {
      const cleanDocs = [];
      for (const d of snap.docs) {
        const data = d.data();
        if (isSensitivePushSettingsDoc(data, d.id)) continue; // ไม่ส่งออก endpoint & subscription keys
        if (isLegacyExpenseMonthDoc(data, d.id)) {
          if (Array.isArray(data.items)) {
            for (const item of data.items) {
              if (item && typeof item === 'object') legacyFallbackExpenses.push(item);
            }
          }
          continue;
        }
        cleanDocs.push({ id: d.id, ...Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toPlain(v)])) });
      }
      out[c] = cleanDocs;
    } else {
      out[c] = snap.docs.map(d => ({ id: d.id, ...Object.fromEntries(Object.entries(d.data()).map(([k, v]) => [k, toPlain(v)])) }));
    }
  }
  if (cols.includes('expense_records') && legacyFallbackExpenses.length) {
    const byId = new Map((out.expense_records || []).map(r => [r.id, r]));
    for (const item of legacyFallbackExpenses) {
      if (item.id && !byId.has(item.id)) byId.set(item.id, item);
    }
    out.expense_records = [...byId.values()];
  }
  return out;
}

export function buildBackupPayload(data, exportDate = localDateStr()) {
  if (!isRecordData(data) || Object.keys(data).length === 0) {
    throw new Error('backup_data_must_be_non_empty_object');
  }
  const exportCollections = Object.keys(data).filter(collection => Object.hasOwn(data, collection)).sort();
  const expectedCollections = [...COLLECTIONS].sort();
  const isComplete = exportCollections.length === expectedCollections.length
    && expectedCollections.every(collection => exportCollections.includes(collection));
  const backupScope = isComplete
    ? { type: 'full', collections: Object.freeze([...COLLECTIONS]) }
    : { type: 'partial', collections: Object.freeze([...exportCollections]) };
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    schemaVersion: '1.0',
    exportDate,
    backupScope,
    data
  };
}

const isRecordData = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function buildRestorePlan(rawText, fileSize = 0) {
  if (fileSize > MAX_BACKUP_FILE_BYTES) throw new Error('ไฟล์ใหญ่เกินไป');
  const json = JSON.parse(rawText);
  if (json?.app !== BACKUP_APP || !json.data || typeof json.data !== 'object' || Array.isArray(json.data)) {
    throw new Error('ไม่ใช่ไฟล์สำรองของ Track Me');
  }
  const plan = Object.fromEntries(Object.keys(SANITIZERS).map(k => [k, []]));
  let bad = 0;

  for (const c of Object.keys(SANITIZERS)) {
    const list = Array.isArray(json.data[c]) ? json.data[c] : [];
    for (const o of list) {
      if (!o || typeof o !== 'object') { bad++; continue; }
      if (c === 'settings') {
        if (isSensitivePushSettingsDoc(o, o.id)) continue; // ข้าม settings/push เสมอ
        if (isLegacyExpenseMonthDoc(o, o.id)) {
          // แตกข้อมูลรายจ่ายแบบเก่าจากไฟล์สำรองเวอร์ชันก่อนหน้าเข้า expense_records อัตโนมัติ
          const items = Array.isArray(o.items) ? o.items : [];
          for (const item of items) {
            const cleanExp = item && typeof item === 'object' ? SANITIZERS.expense_records(item) : null;
            const expId = typeof item?.id === 'string' && /^[\w-]{1,80}$/.test(item.id) ? item.id : null;
            if (!cleanExp || !expId) { bad++; continue; }
            if (!plan.expense_records.some(r => r.id === expId)) {
              plan.expense_records.push({ id: expId, data: cleanExp });
            }
          }
          continue;
        }
      }
      const clean = SANITIZERS[c](o);
      const id = typeof o?.id === 'string' && /^[\w-]{1,80}$/.test(o.id) ? o.id : null;
      const resolvedId = docIdFor(c, o, id);
      if (!clean || !resolvedId) { bad++; continue; }
      if (!plan[c].some(r => r.id === resolvedId)) {
        plan[c].push({ id: resolvedId, data: clean });
      }
    }
  }

  return {
    exportDate: json.exportDate || '-',
    version: json.version || '?',
    plan,
    bad
  };
}

export async function markExistingRestoreItems(plan, uid, fetchCollectionDocs = c => getDocs(userCol(uid, c))) {
  for (const c of Object.keys(plan)) {
    if (!plan[c].length) continue;
    const have = new Set((await fetchCollectionDocs(c)).docs.map(d => d.id));
    plan[c].forEach(r => { r.exists = have.has(r.id); });
  }
  return plan;
}

export function filterRestoreRows(plan, cols, mode = 'skip') {
  return cols.flatMap(c => (plan?.[c] || []).filter(r => mode === 'overwrite' || !r.exists).map(r => ({ c, ...r })));
}

export async function commitRestoreRows(uid, rows, {
  firestore = db,
  createBatch = writeBatch,
  docRef = userDoc,
  batchSize = RESTORE_BATCH_LIMIT,
  isCurrent = null
} = {}) {
  let committedRecords = 0;
  let committedBatches = 0;
  for (let i = 0; i < rows.length; i += batchSize) {
    if (typeof isCurrent === 'function' && !isCurrent()) {
      const interrupted = new SessionTransitionError();
      interrupted.committedBatches = committedBatches;
      interrupted.committedRecords = committedRecords;
      throw interrupted;
    }
    let b;
    try {
      b = createBatch(firestore);
      rows.slice(i, i + batchSize).forEach(r => b.set(docRef(uid, r.c, r.id), r.data));
    } catch (error) {
      const failed = new Error('restore_prewrite_failed');
      failed.code = 'RESTORE_PREWRITE_FAILED';
      failed.committedBatches = committedBatches;
      failed.committedRecords = committedRecords;
      failed.cause = error;
      throw failed;
    }
    try {
      await b.commit();
      if (typeof isCurrent === 'function' && !isCurrent()) {
        const interrupted = new SessionTransitionError();
        interrupted.committedBatches = committedBatches + 1;
        interrupted.committedRecords = committedRecords + rows.slice(i, i + batchSize).length;
        throw interrupted;
      }
      committedBatches += 1;
      committedRecords += rows.slice(i, i + batchSize).length;
    } catch (error) {
      if (error instanceof SessionTransitionError) throw error;
      const failed = new Error('restore_batch_failed');
      failed.code = 'RESTORE_BATCH_FAILED';
      failed.committedBatches = committedBatches;
      failed.committedRecords = committedRecords;
      failed.failedBatchIndex = i / batchSize;
      failed.cause = error;
      throw failed;
    }
  }
}

export async function commitApprovedRestorePlan(plan, {
    uid,
    epoch,
    isCurrent,
    firestore = db,
    createBatch = writeBatch,
    docRef = userDoc,
    fetchExisting = null
  } = {}) {
    const approved = await executeApprovedRestorePlan(plan, { uid, epoch, isCurrent, fetchExisting });
    if (!approved.ok) return approved;
    const rows = plan.rows.map(row => ({ c: row.collection, id: row.id, data: row.data }));
    try {
      await commitRestoreRows(uid, rows, { firestore, createBatch, docRef, isCurrent });
      return { status: 'complete_success', committedBatches: Math.ceil(rows.length / RESTORE_BATCH_LIMIT), committedRecords: rows.length, failedBatches: 0, failedRecords: 0 };
    } catch (error) {
      if (error instanceof SessionTransitionError || error?.code === 'SESSION_INTERRUPTION') {
        return { status: 'session_interruption', reason: 'session_changed', committedBatches: error.committedBatches || 0, committedRecords: error.committedRecords || 0 };
      }
      if (error?.code === 'RESTORE_BATCH_FAILED') {
        return { status: 'partial_batch_failure', reason: 'batch_failed', committedBatches: error.committedBatches, committedRecords: error.committedRecords, failedBatchIndex: error.failedBatchIndex };
      }
      return { status: 'failure_before_write', reason: 'commit_failed', committedBatches: 0, committedRecords: 0 };
    }
  }

export function mountBackup(el) {
  rootEl = el;
  el.innerHTML = `
    <h3 class="font-bold text-slate-800 flex items-center gap-2">${iconSvg('archive', { size: 17, className: 'text-brand shrink-0' })}<span>สำรอง & กู้คืนข้อมูล</span></h3>
    <p class="text-xs text-slate-500">ไฟล์สำรองเป็น JSON ไม่มี API Key ไม่มีรหัสผ่าน และ <b>ไม่รวม Token Push ของเครื่อง</b> แต่<b>มีข้อมูลสุขภาพส่วนบุคคล</b> โปรดเก็บรักษาให้ปลอดภัย</p>
    <div class="flex flex-wrap gap-x-4 gap-y-1 text-sm" id="bk-cols">${Object.entries(COLLECTION_LABELS).map(([k, t]) => `<label class="inline-flex items-center gap-2 min-h-[44px] cursor-pointer"><input type="checkbox" class="w-4 h-4 accent-brand shrink-0" value="${k}" checked><span>${t}</span></label>`).join('')}</div>
    <div class="flex flex-wrap gap-2">
      <button id="bk-export" class="btn btn-primary">${iconSvg('download', { size: 15 })} สำรองข้อมูล (JSON)</button>
      <label class="btn btn-soft cursor-pointer">${iconSvg('upload', { size: 15 })} เลือกไฟล์เพื่อกู้คืน<input id="bk-file" type="file" accept="application/json,.json" class="hidden"></label>
    </div>
    <div id="bk-preview" class="hidden space-y-2 text-sm bg-white border border-slate-100 rounded-xl p-3"></div>`;
  $('#bk-export', el).addEventListener('click', () => exportData(el));
  $('#bk-file', el).addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) readFile(f, el); });
}

const selected = el => [...el.querySelectorAll('#bk-cols input:checked')].map(i => i.value);

async function exportData(el) {
  if (guardPreviewWrite('การสำรองข้อมูล ')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
  const cols = selected(el);
  if (!cols.length) return toast('เลือกอย่างน้อย 1 หมวด', 'err');
  try {
    const data = await collectBackupData(uid, cols);
    if (!isAuthEpochCurrent(epoch, uid)) return;
    downloadFile(`trackme-backup-${localDateStr()}.json`, JSON.stringify(buildBackupPayload(data), null, 2), 'application/json');
    toast('สำรองข้อมูลแล้ว — เก็บไฟล์นี้ให้ปลอดภัย');
  } catch (e) {
    if (isSessionTransitionError(e) || !isAuthEpochCurrent(epoch, uid)) return;
    toast('สำรองไม่สำเร็จ: ' + e.message, 'err');
  }
}

async function readFile(file, el) {
  if (guardPreviewWrite('การกู้คืนข้อมูล ')) return;
  if (!state.uid) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const box = $('#bk-preview', el);
  box.classList.remove('hidden');
  try {
    const rawText = await file.text();
    if (!isAuthEpochCurrent(epoch, uid)) return;
    if (file.size > MAX_BACKUP_FILE_BYTES) throw new Error('ไฟล์ใหญ่เกินไป');
    const payload = JSON.parse(rawText);
    const existingByCollection = {};
    for (const collectionName of Object.keys(payload?.data || {})) {
      if (!COLLECTIONS.includes(collectionName)) continue;
      existingByCollection[collectionName] = (await getDocs(userCol(uid, collectionName))).docs.map(doc => ({ id: doc.id }));
    }
    const preview = previewBackupRestore(payload, { existingByCollection });
    if (!isAuthEpochCurrent(epoch, uid)) return;
    parsed = { preview, payload, uid, epoch, existingByCollection };
    const collectionRows = Object.entries(preview.collections).map(([c, summary]) => {
      const conflicts = preview.conflicts.filter(conflict => conflict.collection === c).length;
      const status = summary.unsupported ? 'ไม่รองรับ Schema'
        : summary.malformed ? 'โครงสร้างเสียหาย'
        : summary.invalidRecordCount ? 'มีรายการไม่ถูกต้อง'
        : summary.duplicateCount ? 'มี ID ซ้ำ'
        : summary.eligible ? 'พร้อมกู้คืน' : 'ไม่พร้อมกู้คืน';
      return `<tr><td class="pr-4">${esc(COLLECTION_LABELS[c] || c)}</td><td class="pr-4">ทั้งหมด ${summary.recordCount}</td><td class="pr-4 text-amber-700">ชน ${conflicts}</td><td>${esc(status)}</td></tr>`;
    }).join('');
    box.innerHTML = `<p class="font-semibold">ไฟล์สำรองวันที่ ${esc(payload.exportDate || '-')} (v${esc(payload.version || '?')}) — Schema ${esc(payload.schemaVersion || '-')}</p>
      <table class="text-xs"><tbody>${collectionRows || '<tr><td>ไม่พบข้อมูล</td></tr>'}</tbody></table>
      ${preview.errors.length ? `<p class="text-xs text-amber-700">รายการที่บล็อก: ${preview.errors.map(esc).join(', ')}</p>` : ''}
      <fieldset id="bk-restore-selection" class="space-y-1"><legend class="text-xs font-semibold">เลือกหมวดสำหรับกู้คืน</legend>
      ${Object.entries(preview.collections).filter(([, summary]) => !summary.unsupported).map(([c, summary]) => {
        const conflicts = preview.conflicts.filter(conflict => conflict.collection === c && conflict.reason === 'existing_record_conflict').length;
        const reason = summary.malformed ? 'โครงสร้างหมวดเสียหาย'
          : summary.invalidRecordCount ? 'มีรายการไม่ถูกต้อง'
          : summary.duplicateCount ? 'มี Document ID ซ้ำ'
          : summary.eligible ? `ทั้งหมด ${summary.recordCount} รายการ; ชน ${conflicts}` : 'ไม่พร้อมกู้คืน';
        return `<label class="flex items-center gap-2 min-h-[44px] text-xs ${summary.eligible ? '' : 'text-slate-400'}"><input type="checkbox" value="${esc(c)}" ${summary.eligible ? 'checked' : 'disabled'}><span>${esc(COLLECTION_LABELS[c] || c)} — ${esc(reason)}</span></label>`;
      }).join('')}
      </fieldset>
      <label class="flex items-center gap-2 min-h-[44px] text-xs cursor-pointer"><input type="radio" class="w-4 h-4 accent-brand shrink-0" name="bk-mode" value="skip" checked><span>เพิ่มเฉพาะรายการใหม่ (แนะนำ — ไม่ทับของเดิม)</span></label>
      <label class="flex items-center gap-2 min-h-[44px] text-xs cursor-pointer"><input type="radio" class="w-4 h-4 accent-brand shrink-0" name="bk-mode" value="overwrite"><span>เขียนทับรายการที่มีอยู่ด้วยข้อมูลในไฟล์</span></label>
      <p class="text-xs text-slate-500">จะนำเข้าเฉพาะหมวดที่พร้อมกู้คืนและผู้ใช้เลือกไว้ด้านบน; หมวดไม่รองรับจะไม่ถูกเขียน</p>
      <button id="bk-go" class="btn btn-primary"${preview.collections && Object.values(preview.collections).some(summary => summary.eligible) ? '' : ' disabled'}>${iconSvg('upload', { size: 15 })} เริ่มกู้คืน</button>`;
    $('#bk-go', box).addEventListener('click', () => restore(el, box));
  } catch (e) {
    if (isSessionTransitionError(e)) return;
    parsed = null;
    box.innerHTML = `<p class="text-rose-600">${esc(e.message)}</p>`;
  }
}

async function restore(el, box) {
  if (!navigator.onLine) return toast('ต้องออนไลน์ระหว่างกู้คืน', 'err');
  if (!state.uid) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const mode = box.querySelector('input[name="bk-mode"]:checked').value;
  if (!parsed?.preview?.backupValid) return toast('ไฟล์สำรองไม่ผ่านเงื่อนไขสำคัญ');
  const cols = [...box.querySelectorAll('#bk-restore-selection input:checked')].map(input => input.value)
    .filter(c => parsed.preview.collections?.[c]?.eligible);
  const counts = previewRowCount(parsed.preview, cols, mode);
  if (!cols.length) return toast('ไม่มีหมวดที่พร้อมกู้คืน');
  const unsupportedCount = Object.values(parsed.preview.collections).filter(summary => summary.unsupported).length;
  const excludedCount = Object.values(parsed.preview.collections).reduce((total, summary) =>
    total + (summary.invalidRecordCount || 0) + (summary.duplicateCount || 0), 0);
  const goBtn = $('#bk-go', box);
  await backupSubmitLock.run('restore', async () => {
    const approval = createApprovedRestorePlan(parsed.preview, {
      uid,
      epoch,
      selectedCollections: cols,
      mode,
      payload: parsed.payload,
      existingByCollection: parsed.existingByCollection
    });
    if (!approval.ok) return toast('แผนกู้คืนไม่ผ่านการตรวจสอบ', 'err');
    const ok = await confirmDialog({
      title: mode === 'overwrite' ? 'ยืนยันการเขียนทับข้อมูล?' : 'ยืนยันการกู้คืนข้อมูล?',
      message: mode === 'overwrite'
        ? `หมวดที่เลือก ${cols.length} หมวด\nรายการใหม่ ${counts.newCount}\nรายการเดิมที่จะเขียนทับ ${counts.existingCount}\nรายการที่ไม่รวม ${excludedCount}\nหมวดไม่รองรับที่ไม่กู้คืน ${unsupportedCount}`
        : `หมวดที่เลือก ${cols.length} หมวด\nรายการใหม่ ${counts.newCount}\nรายการเดิมจะถูกข้าม\nรายการที่ไม่รวม ${excludedCount}\nหมวดไม่รองรับที่ไม่กู้คืน ${unsupportedCount}`,
      confirmText: mode === 'overwrite' ? 'ยืนยันเขียนทับ' : 'เริ่มกู้คืน',
      cancelText: 'ยกเลิก',
      danger: mode === 'overwrite'
    });
    if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
    if (goBtn) goBtn.disabled = true;
    try {
      const result = await commitApprovedRestorePlan(approval.plan, {
        uid,
        epoch,
        isCurrent: () => isAuthEpochCurrent(epoch, uid),
        fetchExisting: async collection => (await getDocs(userCol(uid, collection))).docs.map(doc => ({ id: doc.id }))
      });
      if (result.status === 'complete_success') {
        toast(`กู้คืนสำเร็จ ${result.committedRecords} รายการ`);
        box.classList.add('hidden');
        parsed = null;
      } else if (result.status === 'stale_plan') {
        toast('ข้อมูลเปลี่ยนแปลงจาก Preview กรุณาตรวจไฟล์ใหม่', 'err');
      } else if (result.status === 'session_interruption') {
        toast('เซสชันเปลี่ยนระหว่างกู้คืน ระบบหยุดการเขียน', 'err');
      } else if (result.status === 'partial_batch_failure') {
        toast(`กู้คืนบางส่วน: สำเร็จ ${result.committedRecords} รายการ`, 'err');
      } else {
        toast('กู้คืนไม่สำเร็จ: ' + (result.reason || ''), 'err');
      }
    } catch (e) {
      toast('กู้คืนไม่สำเร็จ: ' + e.message, 'err');
    } finally {
      if (goBtn?.isConnected) goBtn.disabled = false;
    }
  });
}
