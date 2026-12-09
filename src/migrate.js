import { collection, getDocs, getDoc, query, where, doc } from 'firebase/firestore';
import { db, userCol, userDoc } from './firestore.js';
import { state, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { guardPreviewWrite } from './preview.js';
import { $, esc, toast, confirmDialog } from './util.js';
import { SANITIZERS } from './schema.js';
import { iconSvg } from './icons.js';
import {
  canonicalImportValue,
  commitChunkedOperations,
  createSubmitLock,
  isSessionTransitionError
} from './batch.js';

// LEGACY / INACTIVE: The Room Code migration UI was removed from the current app.
// This module remains only for historical reference and pure migration-planning tests.
// firestore.rules.migration denies all client access to legacy top-level collections.
// Do not mount this UI or re-enable client-side legacy reads/deletes; use a separately
// designed owner-controlled administrative migration if legacy data recovery is required.
const OLD = ['food_records', 'period_records', 'body_records'];
const migrateSubmitLock = createSubmitLock();
let found = null;
let rootEl = null;
let allowDeleteOld = false;

export function resetMigrateState() {
  found = null;
  allowDeleteOld = false;
  if (rootEl) {
    const out = $('#mg-out', rootEl);
    if (out) out.innerHTML = '';
  }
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
    <h3 class="font-bold text-slate-800 flex items-center gap-2">${iconSvg('truck', { size: 17, className: 'text-brand shrink-0' })}<span>ย้ายข้อมูลจาก Room Code เดิม</span></h3>
    <p class="text-xs text-slate-500">ถ้าเคยบันทึกข้อมูลไว้ก่อนมีระบบล็อกอิน ใส่รหัสห้องเดิมเพื่อย้ายข้อมูลเข้าบัญชีนี้ (ย้ายซ้ำได้ ไม่เกิดข้อมูลซ้ำ และไม่เขียนทับข้อมูลเดิมที่เนื้อหาต่างกัน) — ต้องใช้ Firestore Rules ชุดย้ายข้อมูล (firestore.rules.migration) ก่อน</p>
    <div class="flex gap-2"><input id="mg-room" class="input" placeholder="รหัสห้องเดิม" value="${esc(localStorage.getItem('room_code') || '')}"><button id="mg-scan" class="btn btn-soft whitespace-nowrap">${iconSvg('search', { size: 15 })} ตรวจสอบ</button></div>
    <div id="mg-out" class="text-sm space-y-2"></div>`;
  $('#mg-scan', el).addEventListener('click', () => scan(el));
}

async function scan(el) {
  if (guardPreviewWrite('การย้ายข้อมูล ')) return;
  if (!state.uid) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const room = $('#mg-room', el).value.trim(), out = $('#mg-out', el);
  if (!room) return;
  out.textContent = 'กำลังตรวจสอบ...';
  try {
    const nextFound = {};
    for (const c of OLD) {
      nextFound[c] = (await getDocs(query(collection(db, c), where('room', '==', room)))).docs;
      if (!isAuthEpochCurrent(epoch, uid)) return;
    }
    found = nextFound;
    allowDeleteOld = false;
    const total = Object.values(found).reduce((a, l) => a + l.length, 0);
    if (!total) { out.textContent = 'ไม่พบข้อมูลในห้องนี้'; return; }
    out.innerHTML = `<p>พบ: อาหาร ${found.food_records.length} · ประจำเดือน ${found.period_records.length} · น้ำหนัก ${found.body_records.length} รายการ</p>
      <div id="mg-status" class="space-y-1"></div>
      <div class="flex flex-wrap gap-2">
        <button id="mg-go" class="btn btn-primary">${iconSvg('check', { size: 15 })} ย้ายเข้าบัญชีนี้</button>
        <button id="mg-del" class="btn btn-ghost hidden">${iconSvg('trash', { size: 15 })} ลบข้อมูลเดิมในห้องนี้ (หลังตรวจว่าย้ายครบแล้ว)</button>
      </div>`;
    $('#mg-go', out).addEventListener('click', () => run(out));
    $('#mg-del', out).addEventListener('click', () => removeOld(out));
  } catch (e) {
    if (!isAuthEpochCurrent(epoch, uid)) return;
    out.innerHTML = `<p class="text-rose-600">อ่านข้อมูลเดิมไม่ได้ (${esc(e.code || e.message)}) — ต้องเผยแพร่ firestore.rules.migration ชั่วคราวก่อน ตามขั้นตอนใน docs/SETUP.md</p>`;
  }
}

async function run(out) {
  if (!navigator.onLine) return toast('ต้องออนไลน์', 'err');
  if (!state.uid || !found) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const rows = [];
  let skippedInvalid = 0;
  for (const c of OLD) for (const d of found[c]) {
    const clean = SANITIZERS[c](d.data());
    clean ? rows.push({ c, id: d.id, data: clean }) : skippedInvalid++;
  }

  const goBtn = $('#mg-go', out);
  const statusEl = $('#mg-status', out);
  const delBtn = $('#mg-del', out);
  allowDeleteOld = false;
  delBtn?.classList.add('hidden');

  await migrateSubmitLock.run(`migrate:${uid}`, async () => {
    if (goBtn) goBtn.disabled = true;
    try {
      const existingByKey = new Map();
      const targetCols = [...new Set(rows.map(r => r.c))];
      for (const c of targetCols) {
        const destSnap = await getDocs(userCol(uid, c));
        if (!isAuthEpochCurrent(epoch, uid)) return;
        for (const docSnap of destSnap.docs) {
          existingByKey.set(`${c}/${docSnap.id}`, docSnap.data());
        }
      }

      // Fallback exact doc check for any row if needed (e.g. if a mocked/partial query didn't include it)
      for (const r of rows) {
        const key = `${r.c}/${r.id}`;
        if (existingByKey.has(key)) continue;
        const snap = await getDoc(userDoc(uid, r.c, r.id));
        if (!isAuthEpochCurrent(epoch, uid)) return;
        if (snap?.exists?.()) {
          existingByKey.set(key, snap.data());
        }
      }

      const plan = planLegacyRoomMigration(rows, existingByKey);
      if (plan.toWrite.length > 0) {
        const ops = plan.toWrite.map(r => ({ type: 'set', ref: userDoc(uid, r.c, r.id), data: r.data }));
        await commitChunkedOperations(ops, {
          dbInstance: db,
          isCurrent: () => isAuthEpochCurrent(epoch, uid)
        });
        if (!isAuthEpochCurrent(epoch, uid)) return;
      }

      const totalSource = rows.length + skippedInvalid;
      const verifiedSafeCount = plan.toWrite.length + plan.toSkipExisting.length;
      const canDeleteSource =
        totalSource > 0 &&
        skippedInvalid === 0 &&
        plan.collisions.length === 0 &&
        verifiedSafeCount === totalSource;

      const parts = [];
      if (plan.toWrite.length) parts.push(`ย้ายสำเร็จ ${plan.toWrite.length} รายการ`);
      if (plan.toSkipExisting.length) parts.push(`ข้ามข้อมูลที่ซ้ำ/เหมือนกันแล้ว ${plan.toSkipExisting.length} รายการ`);
      if (skippedInvalid) parts.push(`ข้ามข้อมูลไม่สมบูรณ์ ${skippedInvalid} รายการ`);
      if (plan.collisions.length) parts.push(`พบ ID ชนกับข้อมูลเดิมที่เนื้อหาต่างกัน ${plan.collisions.length} รายการ (ไม่ได้เขียนทับ)`);

      if (statusEl) {
        const collisionNote = plan.collisions.length
          ? `<p class="text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2">⚠️ พบ Document ID ชนกับข้อมูลที่มีอยู่แล้วแต่เนื้อหาต่างกัน ${plan.collisions.length} รายการ (${plan.collisions.slice(0, 5).map(c => esc(`${c.c}/${c.id}`)).join(', ')}${plan.collisions.length > 5 ? '…' : ''}) — ระบบไม่ได้เขียนทับข้อมูลเดิมอัตโนมัติ และซ่อนปุ่มลบข้อมูลเดิมไว้</p>`
          : '';
        const invalidNote = skippedInvalid > 0
          ? `<p class="text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2">⚠️ มีข้อมูลต้นทางที่รูปแบบไม่สมบูรณ์และไม่ได้ย้าย ${skippedInvalid} รายการ — จึงซ่อนปุ่มลบข้อมูลเดิมไว้เพื่อป้องกันข้อมูลสูญหาย</p>`
          : '';
        const summaryNote = parts.length
          ? `<p class="${(plan.collisions.length || skippedInvalid) ? 'text-slate-700' : 'text-emerald-700'}">${esc(parts.join(' · '))}</p>`
          : '';
        statusEl.innerHTML = summaryNote + collisionNote + invalidNote;
      }

      allowDeleteOld = canDeleteSource;
      if (plan.collisions.length > 0) {
        toast(`พบข้อมูล ID ชนกัน ${plan.collisions.length} รายการ จึงไม่ได้เขียนทับอัตโนมัติ`, 'err');
        delBtn?.classList.add('hidden');
      } else if (skippedInvalid > 0) {
        toast(`ย้ายเฉพาะรายการที่สมบูรณ์แล้ว แต่มี ${skippedInvalid} รายการไม่สมบูรณ์ จึงยังซ่อนปุ่มลบข้อมูลเดิม`, 'err');
        delBtn?.classList.add('hidden');
      } else {
        toast(parts.join(' · ') || 'ไม่มีรายการใหม่ที่ต้องย้าย');
        if (canDeleteSource) delBtn?.classList.remove('hidden');
        else delBtn?.classList.add('hidden');
      }
    } catch (e) {
      if (isSessionTransitionError(e) || !isAuthEpochCurrent(epoch, uid)) return;
      toast('ย้ายไม่สำเร็จ: ' + e.message, 'err');
    } finally {
      if (goBtn?.isConnected) goBtn.disabled = false;
    }
  });
}

async function removeOld(out) {
  if (!state.uid || !found || !allowDeleteOld) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const ok = await confirmDialog({
    title: 'ลบข้อมูลเดิมถาวร?',
    message: 'ลบข้อมูลเดิมในห้องนี้ถาวร? (ข้อมูลที่ย้ายมาแล้วในบัญชีนี้จะไม่ถูกลบ) ควรสำรองข้อมูลเป็นไฟล์ก่อน',
    confirmText: 'ลบข้อมูลเดิมถาวร',
    cancelText: 'ยกเลิก',
    danger: true
  });
  if (!ok || !isAuthEpochCurrent(epoch, uid)) return;
  const delBtn = $('#mg-del', out);
  await migrateSubmitLock.run(`remove-old:${uid}`, async () => {
    if (delBtn) delBtn.disabled = true;
    try {
      const ops = [];
      for (const c of OLD) {
        for (const d of found[c]) ops.push({ type: 'delete', ref: doc(db, c, d.id) });
      }
      await commitChunkedOperations(ops, {
        dbInstance: db,
        isCurrent: () => isAuthEpochCurrent(epoch, uid)
      });
      if (!isAuthEpochCurrent(epoch, uid)) return;
      toast('ลบข้อมูลเดิมแล้ว');
      out.innerHTML = 'ลบข้อมูลในห้องเดิมเรียบร้อย';
    } catch (e) {
      if (isSessionTransitionError(e) || !isAuthEpochCurrent(epoch, uid)) return;
      toast('ลบไม่สำเร็จ: ' + e.message, 'err');
    } finally {
      if (delBtn?.isConnected) delBtn.disabled = false;
    }
  });
}
