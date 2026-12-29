import { createRecordRepository } from './repositories/recordRepository.js';
import { firestoreRecordStore } from './repositories/firestoreRecordStore.js';
import { state, getAuthEpoch, isAuthEpochCurrent, registerAccountResetHook } from './state.js';
import { $, esc, fmtDate, localDateStr, addDays, daysBetween, toast, addMonthsLocal } from './util.js';
import { periodStats, REMIND_OPTIONS, remindLabel, getPeriodRemindDays, setPeriodRemindDays } from './periodStats.js';
import { syncPeriodRemindToPush, checkAndDispatchForegroundReminders } from './push.js';
import {
  addMonthsSafe,
  classifyScheduleStatus,
  matchesScheduleFilter,
  resolveRuleNextDate,
  summarizeScheduleItems
} from './reminderParser.js';
import { advanceRecurringDate, estimateMonthlyRecurringTotal, expenseSettingDocId } from './expenseLogic.js';
import { iconBubble, iconSvg } from './icons.js';
import { guardPreviewWrite } from './preview.js';
import { createSubmitLock } from './batch.js';
import { getScopedPeriodDismissed, setScopedPeriodDismissed } from './storageIsolation.js';

let root;
let statusFilter = 'all';
const selectedKeys = new Set();
const remindersSubmitLock = createSubmitLock();
const recordRepository = createRecordRepository(firestoreRecordStore);

export function resetRemindersState() {
  statusFilter = 'all';
  selectedKeys.clear();
  remindersSubmitLock.clear();
  if (root?.isConnected) {
    renderReminders();
  }
}

registerAccountResetHook(resetRemindersState);

function resolveAllRawReminderItems(today = localDateStr()) {
  const petName = id => (state.petProfiles || []).find(p => p.id === id)?.name || 'สัตว์เลี้ยง';
  const allRaw = [
    ...(state.petCare || []).filter(x => x.recordKind !== 'symptom').map(x => ({
      ...x,
      col: 'pet_care_records',
      uidKey: `pet_care_records:${x.id}`,
      title: x.type || 'นัดสัตว์เลี้ยง',
      subLabel: petName(x.petId),
      remindDays: x.remindDays !== undefined && x.remindDays !== null ? Number(x.remindDays) : 7
    })),
    ...(state.replacements || []).map(x => ({
      ...x,
      col: 'replacement_records',
      uidKey: `replacement_records:${x.id}`,
      title: x.name || 'รายการเตือน',
      subLabel: x.category || 'เปลี่ยนของ',
      remindDays: x.remindDays !== undefined && x.remindDays !== null ? Number(x.remindDays) : 7
    }))
  ];
  return allRaw.map(item => {
    if (!item.done && item.rule && ['same_as', 'weekly_except_linked'].includes(item.rule.kind)) {
      const resolved = resolveRuleNextDate(item.rule, allRaw, today, true);
      if (resolved) return { ...item, nextDate: resolved };
    }
    return item;
  });
}

// รายการที่มีกำหนดการทั้งหมด (ใช้ทั้งตั้งค่าระยะเตือนรายตัว/หลายตัว และคัดกรองรายการที่ถึงเกณฑ์เตือน)
export function trackedSources() {
  const petName = id => (state.petProfiles || []).find(p => p.id === id)?.name || 'สัตว์เลี้ยง';
  const rows = [];
  const today = localDateStr();
  const allReminderItems = [
    ...(state.petCare || []).filter(x => x.recordKind !== 'symptom').map(x => ({ ...x, title: x.type || 'ดูแลสัตว์เลี้ยง' })),
    ...(state.replacements || []).map(x => ({ ...x, title: x.name || 'รายการเตือน' }))
  ];
  const resolveDue = x => {
    if (x.rule && ['same_as', 'weekly_except_linked'].includes(x.rule.kind)) {
      return resolveRuleNextDate(x.rule, allReminderItems, today, true) || x.nextDate;
    }
    return x.nextDate;
  };

  for (const x of state.petCare || []) {
    if (x.recordKind === 'symptom') continue;
    const dueDate = resolveDue(x);
    if (x.done || !dueDate) continue;
    const remindDays = x.remindDays !== undefined && x.remindDays !== null ? Number(x.remindDays) : 7;
    rows.push({
      uidKey: `pet_care_records:${x.id}`,
      col: 'pet_care_records',
      id: x.id,
      date: dueDate,
      dueTime: x.dueTime || '',
      remindDays,
      dismissedFor: x.dismissedFor || null,
      paused: x.paused === true,
      lastDoneAt: x.lastDoneAt || null,
      completedCount: Number(x.completedCount) || 0,
      repeatMonths: x.repeatMonths ?? null,
      intervalDays: x.intervalDays ?? null,
      rule: x.rule || null,
      icon: '🐾',
      iconKey: 'care',
      label: `${x.type || 'นัดสัตว์เลี้ยง'} · ${petName(x.petId)}`,
      detail: x.rule?.summary && x.rule.kind !== 'once' ? x.rule.summary : (x.note || 'ตารางนัดและดูแล')
    });
  }

  for (const x of state.replacements || []) {
    const dueDate = resolveDue(x);
    if (x.done || !dueDate) continue;
    const remindDays = x.remindDays !== undefined && x.remindDays !== null ? Number(x.remindDays) : 7;
    const cat = x.category || 'เปลี่ยนของ';
    const icon = cat === 'เอกสาร/ประกัน/ภาษี' ? '📄' : cat === 'นัดหมาย/อื่น ๆ' ? '📌' : '🔄';
    const iconKey = cat === 'เอกสาร/ประกัน/ภาษี' ? 'report' : cat === 'นัดหมาย/อื่น ๆ' ? 'pin' : 'cycle';
    rows.push({
      uidKey: `replacement_records:${x.id}`,
      col: 'replacement_records',
      id: x.id,
      date: dueDate,
      dueTime: x.dueTime || '',
      remindDays,
      dismissedFor: x.dismissedFor || null,
      paused: x.paused === true,
      lastDoneAt: x.lastDoneAt || null,
      completedCount: Number(x.completedCount) || 0,
      repeatMonths: x.repeatMonths ?? null,
      intervalDays: x.intervalDays ?? null,
      rule: x.rule || null,
      icon,
      iconKey,
      label: `${x.name} · ${cat}`,
      detail: x.rule?.summary && x.rule.kind !== 'once' ? x.rule.summary : (x.note || 'บันทึกแจ้งเตือน')
    });
  }

  for (const p of state.trackedProducts || []) {
    const exp = p.expiryDate || (p.openedDate && p.paoMonths ? addMonthsLocal(p.openedDate, Number(p.paoMonths)) : p.paoExpiry);
    if (exp) {
      const remindDays = p.remindDays !== undefined && p.remindDays !== null ? Number(p.remindDays) : 30;
      rows.push({
        uidKey: `tracked_products:${p.id}`,
        col: 'tracked_products',
        id: p.id,
        kind: 'exp',
        date: exp,
        remindDays,
        dismissedFor: p.dismissedFor || null,
        icon: '📅',
        iconKey: 'weekly',
        label: `${p.name} · ใกล้หมดอายุ`,
        detail: exp < localDateStr() ? 'เลยกำหนดแล้ว' : 'ควรใช้ก่อน'
      });
    }
  }

  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

// รายการแจ้งเตือนที่ถึงเกณฑ์เตือนตอนนี้ (ใช้ในกระดิ่ง, หน้า Home, และหน้าแจ้งเตือน)
export function collectReminders() {
  const today = localDateStr();
  const rows = [];

  for (const x of trackedSources()) {
    if (x.paused) continue;
    if (x.remindDays < 0) continue;
    if (x.dismissedFor === x.date) continue;
    if (daysBetween(today, x.date) <= x.remindDays) {
      rows.push(x);
    }
  }

  for (const p of state.trackedProducts || []) {
    if (p.quantity != null && p.lowAt != null && Number(p.quantity) <= Number(p.lowAt) && !p.lowDismissed) {
      rows.push({
        uidKey: `tracked_products:${p.id}:low`,
        col: 'tracked_products',
        id: p.id,
        kind: 'low',
        date: today,
        remindDays: null,
        icon: '📦',
        iconKey: 'inventory',
        label: `${p.name} · สต๊อกใกล้หมด`,
        detail: `เหลือ ${p.quantity} ${p.unit || 'หน่วย'}`
      });
    }
  }

  const pLead = getPeriodRemindDays();
  const cycle = periodStats(state.period || []);
  if (pLead >= 0 && cycle?.next && getScopedPeriodDismissed(state.uid) !== cycle.next) {
    const until = daysBetween(today, cycle.next);
    if (until <= pLead && until >= -7) {
      rows.push({
        uidKey: 'period:next',
        col: 'period',
        date: cycle.next,
        remindDays: pLead,
        icon: '🌸',
        iconKey: 'period',
        label: 'ประจำเดือนใกล้ถึงรอบ',
        detail: until === 0 ? 'คาดว่ามาวันนี้ (ค่าประมาณ)' : until < 0 ? `เลยวันคาดการณ์ ${-until} วัน (ค่าประมาณ)` : `อีก ${until} วัน (ค่าประมาณ)`
      });
    }
  }

  rows.sort((a, b) => a.date.localeCompare(b.date) || (a.dueTime || '99:99').localeCompare(b.dueTime || '99:99'));
  return rows;
}

export async function runForegroundReminderCheck(now = new Date()) {
  if (!state.uid) return { dispatched: 0, dueCount: 0, missedCount: 0, collapsed: false };
  return checkAndDispatchForegroundReminders({ items: collectReminders(), now });
}

// รายการนัดหมาย/แจ้งเตือนเฉพาะของ "วันนั้นๆ" สำหรับป้ายแจ้งเตือนด้านบนในหน้า Planner
export function remindersForDate(dateStr) {
  const rows = trackedSources().filter(x => !x.paused && x.date === dateStr);
  const pLead = getPeriodRemindDays();
  const cycle = periodStats(state.period || []);
  if (pLead >= 0 && cycle?.next === dateStr) {
    rows.push({
      uidKey: 'period:next',
      col: 'period',
      date: cycle.next,
      dueTime: '',
      icon: '🌸',
      iconKey: 'period',
      label: 'คาดการณ์รอบเดือน',
      detail: 'ค่าประมาณ'
    });
  }
  return rows.sort((a, b) => (a.dueTime || '99:99').localeCompare(b.dueTime || '99:99'));
}

// รายการนัดหมาย/แจ้งเตือนทั้งหมดของวันที่เลือก (รวมรายการที่เสร็จแล้ว เพื่อให้หน้า Home แยก รอดำเนินการ / เสร็จแล้ว และติ๊กสลับสถานะได้)
export function dailyItemsForDate(dateStr) {
  const petName = id => (state.petProfiles || []).find(p => p.id === id)?.name || 'สัตว์เลี้ยง';
  const rows = [];
  const allRaw = resolveAllRawReminderItems(dateStr);

  for (const x of allRaw) {
    if (x.paused) continue;
    const dueDate = x.nextDate || (x.done && x.dismissedFor === dateStr ? dateStr : null);
    if (dueDate !== dateStr) continue;
    const isPet = x.col === 'pet_care_records';
    const cat = x.category || (isPet ? 'สัตว์เลี้ยง' : 'เปลี่ยนของ');
    const iconKey = isPet ? 'care' : (cat === 'เอกสาร/ประกัน/ภาษี' ? 'report' : cat === 'นัดหมาย/อื่น ๆ' ? 'pin' : 'cycle');
    const label = isPet ? `${x.type || 'นัดสัตว์เลี้ยง'} · ${petName(x.petId)}` : `${x.name || 'รายการเตือน'} · ${cat}`;
    const isRecurring = Boolean(
      (x.rule && x.rule.kind && x.rule.kind !== 'once')
      || (Number(x.intervalDays) > 0)
      || (Number(x.repeatMonths) > 0)
    );
    rows.push({
      uidKey: x.uidKey,
      col: x.col,
      id: x.id,
      date: dateStr,
      dueTime: x.dueTime || '',
      done: Boolean(x.done),
      isRecurring,
      iconKey,
      label,
      detail: x.rule?.summary && x.rule.kind !== 'once' ? x.rule.summary : (x.note || (isPet ? 'ตารางนัดและดูแล' : 'บันทึกแจ้งเตือน')),
      canToggle: true
    });
  }

  for (const p of state.trackedProducts || []) {
    const exp = p.expiryDate || (p.openedDate && p.paoMonths ? addMonthsLocal(p.openedDate, Number(p.paoMonths)) : p.paoExpiry);
    if (exp === dateStr) {
      rows.push({
        uidKey: `tracked_products:${p.id}`,
        col: 'tracked_products',
        id: p.id,
        date: exp,
        dueTime: '',
        done: false,
        isRecurring: false,
        iconKey: 'weekly',
        label: `${p.name} · ใกล้หมดอายุ`,
        detail: exp < localDateStr() ? 'เลยกำหนดแล้ว' : 'ควรใช้ก่อน',
        canToggle: false
      });
    }
  }

  const pLead = getPeriodRemindDays();
  const cycle = periodStats(state.period || []);
  if (pLead >= 0 && cycle?.next === dateStr) {
    rows.push({
      uidKey: 'period:next',
      col: 'period',
      id: 'next',
      date: cycle.next,
      dueTime: '',
      done: false,
      isRecurring: false,
      iconKey: 'period',
      label: 'คาดการณ์รอบเดือน',
      detail: 'ค่าประมาณ',
      canToggle: false
    });
  }

  return rows.sort((a, b) => (a.dueTime || '99:99').localeCompare(b.dueTime || '99:99') || a.label.localeCompare(b.label, 'th'));
}

function activeRecurringPlans() {
  return (state.expenseSettings || [])
    .filter(item => item?.kind === 'expense_recurring' && item.planId && item.merchant && item.nextDate)
    .sort((a, b) => String(a.nextDate || '').localeCompare(String(b.nextDate || '')));
}

function collectUnifiedSchedules(today = localDateStr()) {
  const items = [];
  const activeAlertKeys = new Set(collectReminders().map(x => x.uidKey));
  const petName = id => (state.petProfiles || []).find(p => p.id === id)?.name || 'สัตว์เลี้ยง';

  for (const src of trackedSources()) {
    const cadence = src.rule?.summary && src.rule.kind !== 'once'
      ? src.rule.summary
      : src.repeatMonths
        ? (src.repeatMonths === 12 ? 'ทุก 1 ปี' : `ทุก ${src.repeatMonths} เดือน`)
        : src.intervalDays
          ? `ทุก ${src.intervalDays} วัน`
          : '';
    items.push({
      ...src,
      nextDate: src.date,
      done: false,
      isAlert: activeAlertKeys.has(src.uidKey),
      cadence,
      canComplete: src.col === 'pet_care_records' || src.col === 'replacement_records'
    });
  }

  for (const x of state.petCare || []) {
    if (x.recordKind === 'symptom' || !x.done) continue;
    items.push({
      uidKey: `pet_care_records:${x.id}`,
      col: 'pet_care_records',
      id: x.id,
      date: x.nextDate || x.date,
      nextDate: x.nextDate || x.date,
      dueTime: x.dueTime || '',
      remindDays: x.remindDays ?? 7,
      done: true,
      lastDoneAt: x.lastDoneAt || x.date || null,
      completedCount: Number(x.completedCount) || 1,
      repeatMonths: x.repeatMonths ?? null,
      intervalDays: x.intervalDays ?? null,
      rule: x.rule || null,
      iconKey: 'care',
      label: `${x.type || 'นัดสัตว์เลี้ยง'} · ${petName(x.petId)}`,
      detail: x.note || 'ทำเสร็จแล้ว',
      cadence: '',
      canComplete: true
    });
  }

  for (const x of state.replacements || []) {
    if (!x.done) continue;
    const cat = x.category || 'เปลี่ยนของ';
    const iconKey = cat === 'เอกสาร/ประกัน/ภาษี' ? 'report' : cat === 'นัดหมาย/อื่น ๆ' ? 'pin' : 'cycle';
    items.push({
      uidKey: `replacement_records:${x.id}`,
      col: 'replacement_records',
      id: x.id,
      date: x.nextDate || x.date,
      nextDate: x.nextDate || x.date,
      dueTime: x.dueTime || '',
      remindDays: x.remindDays ?? 7,
      done: true,
      lastDoneAt: x.lastDoneAt || x.date || null,
      completedCount: Number(x.completedCount) || 1,
      repeatMonths: x.repeatMonths ?? null,
      intervalDays: x.intervalDays ?? null,
      rule: x.rule || null,
      iconKey,
      label: `${x.name} · ${cat}`,
      detail: x.note || 'ทำเสร็จแล้ว',
      cadence: '',
      canComplete: true
    });
  }

  for (const p of state.trackedProducts || []) {
    if (p.quantity != null && p.lowAt != null && Number(p.quantity) <= Number(p.lowAt) && !p.lowDismissed) {
      items.push({
        uidKey: `tracked_products:${p.id}:low`,
        col: 'tracked_products',
        id: p.id,
        kind: 'low',
        date: today,
        nextDate: today,
        remindDays: 0,
        done: false,
        isAlert: true,
        iconKey: 'inventory',
        label: `${p.name} · สต๊อกใกล้หมด`,
        detail: `เหลือ ${p.quantity} ${p.unit || 'หน่วย'}`,
        cadence: '',
        canComplete: false
      });
    }
  }

  for (const plan of activeRecurringPlans()) {
    items.push({
      uidKey: `expense_recurring:${plan.planId}`,
      col: 'expense_recurring',
      id: plan.planId,
      plan,
      date: plan.nextDate,
      nextDate: plan.nextDate,
      remindDays: 7,
      frequency: plan.frequency,
      lastConfirmedDate: plan.lastConfirmedDate || '',
      done: false,
      isAlert: daysBetween(today, plan.nextDate) <= 7,
      iconKey: 'expense',
      label: `${plan.merchant} · ${(Number(plan.amount) || 0).toLocaleString('th-TH')} ฿`,
      detail: `${plan.category} · รอบจ่ายประจำ`,
      cadence: plan.frequency === 'yearly' ? 'รายปี' : 'รายเดือน',
      canComplete: true
    });
  }

  const pLead = getPeriodRemindDays();
  const cycle = periodStats(state.period || []);
  if (pLead >= 0 && cycle?.next && getScopedPeriodDismissed(state.uid) !== cycle.next) {
    const until = daysBetween(today, cycle.next);
    if (until <= pLead && until >= -7) {
      items.push({
        uidKey: 'period:next',
        col: 'period',
        date: cycle.next,
        nextDate: cycle.next,
        remindDays: pLead,
        done: false,
        isAlert: true,
        iconKey: 'period',
        label: 'ประจำเดือนใกล้ถึงรอบ',
        detail: until === 0 ? 'คาดว่ามาวันนี้ (ค่าประมาณ)' : until < 0 ? `เลยวันคาดการณ์ ${-until} วัน` : `อีก ${until} วัน (ค่าประมาณ)`,
        cadence: '',
        canComplete: false
      });
    }
  }

  return items.sort((a, b) => {
    if (Boolean(a.done) !== Boolean(b.done)) return a.done ? 1 : -1;
    return String(a.date || '9999-12-31').localeCompare(String(b.date || '9999-12-31'))
      || String(a.dueTime || '99:99').localeCompare(String(b.dueTime || '99:99'));
  });
}

function computeNextScheduleDate(item, fromDate) {
  if (item.rule && item.rule.kind && item.rule.kind !== 'once') {
    const base = resolveAllRawReminderItems(fromDate).filter(x => x.uidKey !== item.uidKey);
    const resolved = resolveRuleNextDate(item.rule, base, fromDate, false);
    if (resolved) return resolved;
  }
  if (item.intervalDays && Number(item.intervalDays) > 0) return addDays(fromDate, Number(item.intervalDays));
  if (item.repeatMonths && Number(item.repeatMonths) > 0) return addMonthsSafe(fromDate, Number(item.repeatMonths));
  return null;
}

async function confirmRecurringBill(plan, triggerBtn = null) {
  if (!state.uid) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
  if (guardPreviewWrite('การบันทึกรายจ่ายประจำ')) return;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  const today = localDateStr();
  let nextDate = advanceRecurringDate(plan.nextDate, plan.frequency, plan.dayOfMonth);
  let guard = 0;
  while (nextDate && nextDate <= today && guard < 1200) {
    nextDate = advanceRecurringDate(nextDate, plan.frequency, plan.dayOfMonth);
    guard += 1;
  }
  if (!nextDate || nextDate <= today) return toast('รอบวันของรายจ่ายประจำไม่ถูกต้อง', 'err');

  const settingId = expenseSettingDocId('expense_recurring', plan.planId);
  const recordId = expenseSettingDocId('expense_recurring', `${plan.planId}_${plan.nextDate}`).replace('expense_recurring_', 'exr_');
  const nowIso = new Date().toISOString();
  const recordData = {
    type: 'expense',
    amount: Math.round((Number(plan.amount) || 0) * 100) / 100,
    category: String(plan.category || 'บิล/ค่าใช้จ่ายประจำ').slice(0, 60),
    date: plan.nextDate <= today ? plan.nextDate : today,
    merchant: String(plan.merchant || '').slice(0, 120),
    note: String(plan.note || '').slice(0, 200),
    source: 'recurring',
    createdAt: nowIso
  };
  const updatedPlanData = {
    kind: 'expense_recurring',
    planId: plan.planId,
    merchant: plan.merchant,
    amount: plan.amount,
    category: plan.category,
    frequency: plan.frequency,
    nextDate,
    dayOfMonth: plan.dayOfMonth,
    lastConfirmedDate: today,
    note: plan.note || '',
    createdAt: plan.createdAt || nowIso,
    updatedAt: nowIso
  };

  await remindersSubmitLock.run(`recurring:${plan.planId}`, async () => {
    if (triggerBtn) triggerBtn.disabled = true;
    try {
      await recordRepository.mutateMany(uid, [
        { type: 'create', collection: 'expense_records', record: { ...recordData, id: recordId, schemaVersion: '1.0' } },
        { type: 'replace', collection: 'settings', record: { ...updatedPlanData, id: settingId, schemaVersion: '1.0' } }
      ]);
      if (!isAuthEpochCurrent(epoch, uid)) return;
      toast(`ยืนยันรายจ่าย ${plan.merchant} และเลื่อนรอบถัดไปเป็น ${fmtDate(nextDate)} แล้ว`);
      renderReminders();
    } catch (err) {
      if (!isAuthEpochCurrent(epoch, uid)) return;
      toast('บันทึกรายจ่ายประจำไม่สำเร็จ: ' + err.message, 'err');
    } finally {
      if (triggerBtn?.isConnected) triggerBtn.disabled = false;
    }
  });
}

export function mountReminders(el) {
  root = el;
  statusFilter = 'all';
  root.addEventListener('change', onChange);
  root.addEventListener('click', onClick);
  renderReminders();
}

async function onChange(e) {
  if (e.target.id === 'nt-period-days') {
    setPeriodRemindDays(e.target.value);
    void import('./period.js').then(m => m.checkReminder());
    syncPeriodRemindToPush();
    renderReminders();
    toast('อัปเดตการเตือนรอบเดือนแล้ว');
    return;
  }
  if (e.target.id === 'nt-sel-all') {
    const srcs = trackedSources();
    srcs.forEach(x => { if (e.target.checked) selectedKeys.add(x.uidKey); else selectedKeys.delete(x.uidKey); });
    renderReminders();
    return;
  }
  const sel = e.target.closest('[data-nt-sel]');
  if (sel) {
    if (sel.checked) selectedKeys.add(sel.dataset.ntSel);
    else selectedKeys.delete(sel.dataset.ntSel);
    renderReminders();
    return;
  }
  const single = e.target.closest('[data-nt-remind]');
  if (single) {
    if (guardPreviewWrite('การตั้งค่าแจ้งเตือนล่วงหน้า')) {
      renderReminders();
      return;
    }
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    const [col, id] = single.dataset.ntRemind.split(':');
    const remindDays = Number(single.value);
    const prevRemind = trackedSources().find(x => x.col === col && x.id === id)?.remindDays;
    await remindersSubmitLock.run(`nt-remind:${col}:${id}`, async () => {
      single.disabled = true;
      try {
        await recordRepository.update(uid, col, id, { remindDays, dismissedFor: null, updatedAt: new Date() });
        if (!isAuthEpochCurrent(epoch, uid)) return;
        toast(`ตั้งเตือนเป็น “${remindLabel(remindDays)}”`);
      } catch (err) {
        if (isAuthEpochCurrent(epoch, uid)) {
          if (single?.isConnected && prevRemind !== undefined) single.value = String(prevRemind);
          toast('อัปเดตไม่สำเร็จ: ' + err.message, 'err');
        }
      } finally {
        if (single?.isConnected) single.disabled = false;
      }
    });
  }
}

export async function completeReminderItemByKey(key, triggerBtn = null, referenceDate = localDateStr()) {
  const item = collectUnifiedSchedules(referenceDate).find(x => x.uidKey === key);
  if (!item) return false;
  if (item.col === 'expense_recurring' && item.plan) {
    await confirmRecurringBill(item.plan, triggerBtn);
    return true;
  }
  if (guardPreviewWrite('การบันทึกสถานะกำหนดการ')) return false;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return false;
  const today = localDateStr();
  const baseDate = item.nextDate && item.nextDate > today ? item.nextDate : today;
  const next = computeNextScheduleDate(item, baseDate);
  const nowIso = new Date().toISOString();
  const nextCount = (Number(item.completedCount) || 0) + 1;
  let updated = false;
  await remindersSubmitLock.run(`nt-complete:${key}`, async () => {
    if (triggerBtn) triggerBtn.disabled = true;
    try {
      if (next) {
        await recordRepository.update(uid, item.col, item.id, {
          date: today,
          nextDate: next,
          done: false,
          dismissedFor: null,
          lastDoneAt: nowIso,
          completedCount: nextCount,
          updatedAt: new Date()
        });
        if (!isAuthEpochCurrent(epoch, uid)) return;
        updated = true;
        toast(`บันทึกเรียบร้อย · รอบถัดไป ${fmtDate(next)}`);
      } else {
        const nextDone = !item.done;
        await recordRepository.update(uid, item.col, item.id, {
          done: nextDone,
          dismissedFor: item.nextDate || today,
          ...(nextDone && { lastDoneAt: nowIso, completedCount: nextCount }),
          updatedAt: new Date()
        });
        if (!isAuthEpochCurrent(epoch, uid)) return;
        updated = true;
        toast(nextDone ? 'ทำเครื่องหมายเสร็จสิ้นแล้ว' : 'เปิดรายการกลับมาอีกครั้งแล้ว');
      }
      if (root?.isConnected) renderReminders();
    } catch (err) {
      if (isAuthEpochCurrent(epoch, uid)) toast('อัปเดตไม่สำเร็จ: ' + err.message, 'err');
    } finally {
      if (triggerBtn?.isConnected) triggerBtn.disabled = false;
    }
  });
  return updated;
}

export async function toggleReminderCompletionForHome(uidKey, col, id, dateStr, nextDone) {
  if (!uidKey || !col || !id || col === 'period' || col === 'tracked_products') return false;
  if (col === 'expense_recurring') {
    return completeReminderItemByKey(uidKey, null, dateStr);
  }
  if (guardPreviewWrite('การบันทึกสถานะกำหนดการ')) return false;
  const uid = state.uid;
  const epoch = getAuthEpoch();
  if (!uid || !isAuthEpochCurrent(epoch, uid)) return false;
  const targetArr = col === 'pet_care_records' ? (state.petCare || []) : (state.replacements || []);
  const raw = targetArr.find(x => x.id === id);
  if (!raw) return false;
  const key = `home-rem:${uidKey}`;
  const today = localDateStr();
  const now = new Date();
  const nowIso = now.toISOString();
  const isRecurring = Boolean(
    (raw.rule && raw.rule.kind && raw.rule.kind !== 'once')
    || (Number(raw.intervalDays) > 0)
    || (Number(raw.repeatMonths) > 0)
  );
  let ok = false;
  await remindersSubmitLock.run(key, async () => {
    try {
      if (nextDone && isRecurring) {
        const baseDate = raw.nextDate && raw.nextDate > today ? raw.nextDate : today;
        const next = computeNextScheduleDate({ ...raw, uidKey }, baseDate);
        const nextCount = (Number(raw.completedCount) || 0) + 1;
        if (next) {
          await recordRepository.update(uid, col, id, {
            date: today,
            nextDate: next,
            done: false,
            dismissedFor: null,
            lastDoneAt: nowIso,
            completedCount: nextCount,
            updatedAt: now
          });
          if (!isAuthEpochCurrent(epoch, uid)) return;
          ok = true;
          toast(`บันทึกเรียบร้อย · รอบถัดไป ${fmtDate(next)}`);
          return;
        }
      }
      const nextCount = (Number(raw.completedCount) || 0) + (nextDone ? 1 : 0);
      await recordRepository.update(uid, col, id, {
        done: Boolean(nextDone),
        dismissedFor: nextDone ? (dateStr || raw.nextDate || today) : null,
        ...(nextDone ? { lastDoneAt: nowIso, completedCount: nextCount } : {}),
        updatedAt: now
      });
      if (!isAuthEpochCurrent(epoch, uid)) return;
      ok = true;
      toast(nextDone ? 'ทำเครื่องหมายเสร็จสิ้นแล้ว' : 'เปิดรายการกลับมาอีกครั้งแล้ว');
    } catch (err) {
      if (isAuthEpochCurrent(epoch, uid)) toast('อัปเดตไม่สำเร็จ: ' + err.message, 'err');
    }
  });
  return ok;
}

async function onClick(e) {
  const statusBtn = e.target.closest('[data-nt-status]');
  if (statusBtn) {
    statusFilter = statusBtn.dataset.ntStatus || 'all';
    renderReminders();
    return;
  }
  if (e.target.closest('#nt-notif-perm')) {
    if (!('Notification' in window)) {
      toast('เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน', 'warn');
      return;
    }
    if (Notification.permission === 'denied') {
      toast('การแจ้งเตือนถูกบล็อกอยู่ — กรุณาเปิดอนุญาตในการตั้งค่าเบราว์เซอร์สำหรับเว็บไซต์นี้', 'warn');
      return;
    }
    window.dispatchEvent(new CustomEvent('trackme:goto', { detail: { tab: 'settings', focus: 'st-push-card' } }));
    return;
  }
  if (e.target.closest('#nt-period-dismiss')) {
    const cycle = periodStats(state.period || []);
    if (cycle?.next) {
      setScopedPeriodDismissed(state.uid, cycle.next);
      $('#reminder-banner')?.classList.add('hidden');
      void import('./period.js').then(m => m.checkReminder());
      renderReminders();
      toast('ปิดเตือนรอบเดือนรอบนี้แล้ว');
    }
    return;
  }
  const bulkApplyBtn = e.target.closest('#nt-bulk-apply');
  if (bulkApplyBtn) {
    if (guardPreviewWrite('การตั้งค่าแจ้งเตือนหลายรายการ')) return;
    if (!state.uid) return toast('กรุณาเข้าสู่ระบบก่อน', 'err');
    const targets = trackedSources().filter(x => selectedKeys.has(x.uidKey));
    if (!targets.length) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    const remindDays = Number($('#nt-bulk-days', root).value);
    await remindersSubmitLock.run('nt-bulk-apply', async () => {
      bulkApplyBtn.disabled = true;
      try {
        const now = new Date();
        for (let start = 0; start < targets.length; start += 450) {
          if (!isAuthEpochCurrent(epoch, uid)) return;
          await recordRepository.mutateMany(uid, targets.slice(start, start + 450).map(item => ({
            type: 'update', collection: item.col, id: item.id,
            patch: { remindDays, dismissedFor: null, updatedAt: now }
          })));
        }
        if (!isAuthEpochCurrent(epoch, uid)) return;
        selectedKeys.clear();
        toast(`ตั้งเตือน ${targets.length} รายการเป็น “${remindLabel(remindDays)}” แล้ว`);
        renderReminders();
      } catch (err) {
        if (!isAuthEpochCurrent(epoch, uid)) return;
        toast('ตั้งเตือนไม่สำเร็จ: ' + err.message, 'err');
      } finally {
        if (bulkApplyBtn?.isConnected) bulkApplyBtn.disabled = false;
      }
    });
    return;
  }

  const completeBtn = e.target.closest('[data-nt-complete]');
  if (completeBtn) {
    await completeReminderItemByKey(completeBtn.dataset.ntComplete, completeBtn);
    return;
  }

  const dismiss = e.target.closest('[data-nt-dismiss]');
  if (dismiss) {
    const key = dismiss.dataset.ntDismiss;
    if (key === 'period:next') {
      const cycle = periodStats(state.period || []);
      if (cycle?.next) setScopedPeriodDismissed(state.uid, cycle.next);
      $('#reminder-banner')?.classList.add('hidden');
      void import('./period.js').then(m => m.checkReminder());
      renderReminders();
      toast('รับทราบแจ้งเตือนรอบนี้แล้ว');
      return;
    }
    const r = collectReminders().find(x => x.uidKey === key);
    if (!r) return;
    if (guardPreviewWrite('การปิดแจ้งเตือนรายการนี้')) return;
    const uid = state.uid;
    const epoch = getAuthEpoch();
    if (!uid || !isAuthEpochCurrent(epoch, uid)) return;
    await remindersSubmitLock.run(`nt-dismiss:${key}`, async () => {
      dismiss.disabled = true;
      try {
        if (r.kind === 'low') {
          await recordRepository.update(uid, r.col, r.id, { lowDismissed: true, updatedAt: new Date() });
        } else {
          await recordRepository.update(uid, r.col, r.id, { dismissedFor: r.date, updatedAt: new Date() });
        }
        if (!isAuthEpochCurrent(epoch, uid)) return;
        toast('ปิดแจ้งเตือนรายการนี้สำหรับรอบนี้แล้ว');
      } catch (err) {
        if (isAuthEpochCurrent(epoch, uid)) toast('อัปเดตไม่สำเร็จ: ' + err.message, 'err');
      } finally {
        if (dismiss?.isConnected) dismiss.disabled = false;
      }
    });
  }
}

export function getNotifPermissionMeta(permission) {
  if (permission === 'granted') {
    return {
      permission: 'granted',
      stateText: 'อนุญาตการแจ้งเตือนแล้ว',
      label: 'แจ้งเตือนบนเครื่องเปิดอยู่',
      icon: 'check-circle',
      className: 'chip min-h-[44px] bg-emerald-50 border border-emerald-300 text-emerald-800 font-semibold',
      disabled: true
    };
  }
  if (permission === 'denied') {
    return {
      permission: 'denied',
      stateText: 'ถูกบล็อกในเบราว์เซอร์',
      label: 'ถูกบล็อกในเบราว์เซอร์',
      icon: 'alert',
      className: 'chip min-h-[44px] bg-rose-50 border border-rose-200 text-rose-700 font-semibold',
      disabled: false
    };
  }
  if (permission === 'default') {
    return {
      permission: 'default',
      stateText: 'ยังไม่ได้อนุญาต',
      label: 'อนุญาตแจ้งเตือน',
      icon: 'notifications',
      className: 'chip min-h-[44px] bg-white border border-brand/40 text-brand-dark hover:bg-sky-soft font-semibold',
      disabled: false
    };
  }
  return {
    permission: 'unsupported',
    stateText: 'เบราว์เซอร์ไม่รองรับ',
    label: 'เบราว์เซอร์ไม่รองรับ',
    icon: 'close',
    className: 'chip min-h-[44px] bg-slate-100 border border-slate-200 text-slate-500',
    disabled: true
  };
}

export function renderReminders() {
  window.dispatchEvent(new Event('trackme:reminders'));
  if (!root?.isConnected) return;

  const today = localDateStr();
  const active = collectReminders();
  const unified = collectUnifiedSchedules(today);
  const stats = summarizeScheduleItems(unified, today);
  const sources = trackedSources();
  const validKeys = new Set(sources.map(x => x.uidKey));
  selectedKeys.forEach(k => { if (!validKeys.has(k)) selectedKeys.delete(k); });

  const recurringBills = activeRecurringPlans();
  const monthlyEstimate = recurringBills.length ? estimateMonthlyRecurringTotal(recurringBills, []) : null;

  const cycle = periodStats(state.period || []);
  const pLead = getPeriodRemindDays();
  const pDismissed = cycle?.next && getScopedPeriodDismissed(state.uid) === cycle.next;
  const notifMeta = getNotifPermissionMeta('Notification' in window ? Notification.permission : 'unsupported');
  const notifState = notifMeta.stateText;

  const visibleItems = unified.filter(item => {
    if (statusFilter === 'all') return !item.done && !item.paused;
    return matchesScheduleFilter(item, statusFilter, today);
  });

  const renderScheduleCard = x => {
    const meta = classifyScheduleStatus(x, today);
    const diff = meta.diffDays;
    const isOverdue = meta.status === 'overdue';
    const isTodayOrDue = x.kind === 'low' || meta.status === 'due_soon';
    const isDoneView = statusFilter === 'done' || meta.status === 'done';
    const when = x.kind === 'low'
      ? 'ถึงเกณฑ์เตือนสต๊อก'
      : isDoneView && meta.lastDoneDate
        ? `ทำล่าสุด ${fmtDate(meta.lastDoneDate)}`
        : diff === null
          ? 'ไม่ระบุวัน'
          : diff < 0
            ? `เลยกำหนด ${-diff} วัน`
            : diff === 0
              ? 'ครบกำหนดวันนี้'
              : `อีก ${diff} วัน`;

    const actionButtons = [];
    if (x.canComplete) {
      if (x.col === 'expense_recurring') {
        if (diff === null || diff <= 7) {
          actionButtons.push(`<button type="button" data-nt-complete="${esc(x.uidKey)}" class="btn btn-primary btn-sm min-h-[44px] text-xs">${iconSvg('check', { size: 14 })}<span>ยืนยันจ่าย</span></button>`);
        }
      } else {
        const doneLabel = meta.isRecurring ? 'ทำแล้ว → รอบถัดไป' : (x.done ? 'เปิดอีกครั้ง' : 'ทำเสร็จแล้ว');
        actionButtons.push(`<button type="button" data-nt-complete="${esc(x.uidKey)}" class="chip min-h-[44px] bg-ok-soft text-green-800 font-semibold">${iconSvg('check', { size: 14 })}<span>${doneLabel}</span></button>`);
      }
    }
    if (x.isAlert && x.col !== 'expense_recurring' && !x.done) {
      actionButtons.push(`<button type="button" data-nt-dismiss="${esc(x.uidKey)}" class="chip min-h-[44px] bg-white border border-slate-200 text-slate-700 shrink-0">รับทราบ / ปิดรอบนี้</button>`);
    }

    return `<article class="rounded-2xl border p-3 flex flex-wrap items-center justify-between gap-2.5 tabular-nums ${isOverdue ? 'border-rose-200 bg-rose-50/50' : isTodayOrDue ? 'border-amber-200 bg-amber-50/45' : meta.status === 'done' || meta.completedRecently ? 'border-emerald-200/80 bg-emerald-50/35' : 'bg-slate-50 border-slate-200/70'}">
      <div class="flex gap-3 items-center min-w-0 flex-1">
        ${iconBubble(x.iconKey || 'notifications', { small: true })}
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-1.5">
            <b class="text-sm truncate text-slate-800">${esc(x.label)}</b>
            ${meta.isRecurring ? `<span class="text-[11px] text-brand-dark font-medium inline-flex items-center gap-0.5">${iconSvg('repeat', { size: 12 })}<span>${esc(x.cadence || 'ทำซ้ำ')}</span></span>` : ''}
          </div>
          <p class="text-xs text-slate-600 inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5">
            <span>${esc(fmtDate(x.date))}</span>
            ${x.dueTime ? `<span class="inline-flex items-center gap-0.5">· ${iconSvg('clock', { size: 12 })} ${esc(x.dueTime)} น.</span>` : ''}
            <span>· <span class="${isOverdue ? 'text-rose-700 font-semibold' : isTodayOrDue ? 'text-amber-800 font-semibold' : 'text-slate-600'}">${esc(when)}</span></span>
            ${meta.completedCount > 0 ? `<span class="text-emerald-700">· ทำแล้ว ${meta.completedCount} ครั้ง</span>` : ''}
            ${x.detail ? `<span class="text-slate-500">· ${esc(x.detail)}</span>` : ''}
          </p>
        </div>
      </div>
      ${actionButtons.length ? `<div class="flex flex-wrap items-center gap-1.5 shrink-0">${actionButtons.join('')}</div>` : ''}
    </article>`;
  };

  const kpiCard = (key, title, count, toneClass, hint) => {
    const activeKpi = statusFilter === key;
    return `<button type="button" data-nt-status="${key}" aria-pressed="${activeKpi ? 'true' : 'false'}" class="rounded-2xl border p-3 text-left min-h-[44px] transition-colors tabular-nums ${activeKpi ? 'ring-2 ring-brand/45 border-brand bg-sky-soft/45' : `bg-white border-slate-200 hover:bg-slate-50`} ${toneClass}">
      <div class="flex items-center justify-between gap-1">
        <span class="text-xs font-semibold text-slate-600">${title}</span>
        <span class="text-lg font-bold text-slate-800">${count}</span>
      </div>
      <p class="text-[11px] text-slate-500 mt-0.5 truncate">${hint}</p>
    </button>`;
  };

  const filterBarHtml = [
    ['all', `ทั้งหมด (${stats.all})`],
    ['due_soon', `ใกล้ถึง (${stats.dueSoon})`],
    ['overdue', `เลยกำหนด (${stats.overdue})`],
    ['done', `เสร็จแล้ว (${stats.done})`]
  ].map(([k, lbl]) => `
    <button type="button" data-nt-status="${k}" role="tab" aria-selected="${statusFilter === k ? 'true' : 'false'}" class="tm-seg-btn min-h-[44px] whitespace-nowrap ${statusFilter === k ? 'is-active' : ''}">${lbl}</button>
  `).join('');

  const listEmptyMsg = statusFilter === 'done'
    ? 'ยังไม่มีกำหนดการที่เสร็จสิ้นหรือรอบประจำที่บันทึกล่าสุด'
    : statusFilter === 'overdue'
      ? 'ไม่มีกำหนดการที่เลยกำหนดอยู่ตอนนี้'
      : statusFilter === 'due_soon'
        ? 'ยังไม่มีรายการใกล้ถึงกำหนดในช่วงเตือน'
        : 'ยังไม่มีกำหนดการที่ติดตามอยู่';

  root.innerHTML = `<div class="lg:col-span-3 space-y-5">
    <section class="card space-y-3.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-lg font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('notifications', { size: 19, className: 'text-brand' })}<span>สรุปยอดและกำหนดการสำคัญ (${active.length} แจ้งเตือน)</span></h2>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" data-page-go="remind" class="btn btn-soft btn-sm min-h-[44px] text-xs">${iconSvg('plus', { size: 14 })}<span>เพิ่ม/จัดการรายการเตือน</span></button>
          <button type="button" data-page-go="settings" data-focus="st-push-card" class="btn btn-ghost btn-sm min-h-[44px] text-xs">${iconSvg('settings', { size: 14 })}<span>ตั้งค่าแจ้งเตือน 12:15 น.</span></button>
        </div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        ${kpiCard('all', 'ทั้งหมด', stats.all, '', monthlyEstimate ? `ประจำ ~${monthlyEstimate.totalMonthly.toLocaleString('th-TH')} ฿/ด.` : `รอบทำซ้ำ ${stats.recurring} รายการ`)}
        ${kpiCard('due_soon', 'ใกล้ถึง', stats.dueSoon, '', 'อยู่ในช่วงเตือน / วันนี้')}
        ${kpiCard('overdue', 'เลยกำหนด', stats.overdue, '', stats.overdue > 0 ? 'ควรจัดการทันที' : 'ไม่มีรายการค้าง')}
        ${kpiCard('done', 'เสร็จแล้ว', stats.done, '', 'เสร็จสิ้น / บันทึกรอบแล้ว')}
      </div>

      <div class="tm-seg tm-seg--4 overflow-x-auto" role="tablist" aria-label="กรองกำหนดการตามสถานะ">
        ${filterBarHtml}
      </div>

      ${monthlyEstimate ? `
        <div class="rounded-xl bg-lav-soft/55 border border-brand/20 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
          <span class="font-semibold text-slate-700 inline-flex items-center gap-1.5">${iconSvg('expense', { size: 14, className: 'text-brand shrink-0' })}<span>รายจ่ายประจำที่ติดตาม (${recurringBills.length} รายการ): <b class="text-brand-dark">${monthlyEstimate.totalMonthly.toLocaleString('th-TH')} ฿/เดือน</b></span></span>
          <button type="button" data-page-go="expense" class="text-xs font-semibold text-brand-dark hover:underline min-h-[44px] inline-flex items-center">ดูงบ &amp; บิลประจำ</button>
        </div>` : ''}

      ${stats.overdue > 0 && statusFilter !== 'overdue' ? `
        <div class="rounded-xl bg-rose-50/80 border border-rose-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-800">
          <span class="font-semibold inline-flex items-center gap-1.5">${iconSvg('alert', { size: 15, className: 'text-rose-600 shrink-0' })}<span>มีรายการเลยกำหนด ${stats.overdue} รายการที่รอตรวจสอบ (ระบบรวมเป็นสรุปเดียวเพื่อไม่แจ้งซ้ำถี่)</span></span>
          <button type="button" data-nt-status="overdue" class="text-xs font-semibold text-rose-700 underline min-h-[44px] inline-flex items-center">ดูรายการเลยกำหนด</button>
        </div>` : ''}

      <div class="space-y-2.5">${visibleItems.length ? visibleItems.map(renderScheduleCard).join('') : `<p class="rounded-2xl bg-ok-soft p-4 text-sm text-green-800 inline-flex items-center gap-2 w-full">${iconSvg('check-circle', { size: 17, className: 'text-emerald-700 shrink-0' })}<span>${listEmptyMsg}</span></p>`}</div>
    </section>

    <section class="card space-y-3">
      <h3 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('period', { size: 17, className: 'text-pink-500' })}<span>แจ้งเตือนรอบเดือน</span></h3>
      <div class="rounded-2xl bg-pink-soft/50 border border-pink-100 p-3 flex flex-wrap items-center justify-between gap-3 tabular-nums">
        <div class="text-sm space-y-0.5">
          <p class="font-semibold text-slate-800">${cycle?.next ? `คาดการณ์รอบถัดไป ~ ${esc(fmtDate(cycle.next))} (อีก ${daysBetween(today, cycle.next)} วัน)` : 'บันทึกรอบเดือนอย่างน้อย 2 ครั้งเพื่อคำนวณวันคาดการณ์'}</p>
          <p class="text-xs text-slate-500">ค่าประมาณจากค่าเฉลี่ยรอบที่ผ่านมา · สถานะแจ้งเตือนของเครื่อง: ${esc(notifState)}</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <select id="nt-period-days" aria-label="แจ้งเตือนรอบเดือนล่วงหน้า" class="input !w-auto text-xs">${REMIND_OPTIONS.map(([v, t]) => `<option value="${v}" ${pLead === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
          <button id="nt-notif-perm" type="button" data-perm="${esc(notifMeta.permission)}" class="${notifMeta.className}" aria-label="${esc(notifMeta.label)} (${esc(notifState)})"${notifMeta.disabled ? ' disabled' : ''}>${iconSvg(notifMeta.icon, { size: 15 })}<span>${esc(notifMeta.label)}</span></button>
          ${cycle?.next && pLead >= 0 && !pDismissed ? '<button id="nt-period-dismiss" type="button" class="chip min-h-[44px] bg-white border border-slate-200 text-slate-600">ปิดเตือนรอบนี้</button>' : ''}
        </div>
      </div>
    </section>

    <section class="card space-y-3">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('sliders', { size: 17, className: 'text-brand' })}<span>ตั้งค่าระยะเวลาแจ้งเตือนล่วงหน้า (รายตัว / หลายรายการ)</span></h3>
          <p class="text-xs text-slate-500">เลือกปรับแจ้งเตือนล่วงหน้า 2 เดือน, 1 เดือน, 2 วีค, 1 วีค, 3 วัน, 2 วัน, 1 วัน หรือปิดแจ้งเตือนได้ทั้งรายตัวและหลายรายการพร้อมกัน</p>
        </div>
      </div>
      <div class="rounded-xl bg-slate-50 border border-slate-100 p-2.5 flex flex-wrap items-center gap-2 text-xs tabular-nums">
        <label class="flex items-center gap-1.5 cursor-pointer min-h-[44px]"><input id="nt-sel-all" type="checkbox" ${sources.length > 0 && sources.every(x => selectedKeys.has(x.uidKey)) ? 'checked' : ''} ${sources.length === 0 ? 'disabled' : ''}> เลือกทั้งหมด (${sources.length})</label>
        <span class="text-slate-500">เลือกแล้ว <b>${selectedKeys.size}</b></span>
        <select id="nt-bulk-days" aria-label="ระยะเวลาแจ้งเตือนล่วงหน้าแบบหลายรายการ" class="input !w-auto text-xs">${REMIND_OPTIONS.map(([v, t]) => `<option value="${v}" ${v === 7 ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <button id="nt-bulk-apply" type="button" class="chip min-h-[44px] bg-sky-soft text-blue-700" ${selectedKeys.size === 0 ? 'disabled' : ''}>ตั้งเตือนรายการที่เลือก</button>
      </div>
      <div class="space-y-2">${sources.map(x => {
        const diff = daysBetween(today, x.date);
        return `<div class="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 flex flex-wrap items-center justify-between gap-2 tabular-nums">
          <label class="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1 min-h-[44px]">
            <input type="checkbox" data-nt-sel="${esc(x.uidKey)}" ${selectedKeys.has(x.uidKey) ? 'checked' : ''}>
            <span class="text-brand shrink-0">${iconSvg(x.iconKey || 'notifications', { size: 16 })}</span>
            <span class="min-w-0">
              <b class="text-xs sm:text-sm block truncate text-slate-800">${esc(x.label)}</b>
              <span class="text-[11px] text-slate-500">ครบกำหนด ${esc(fmtDate(x.date))}${x.dueTime ? ` (${esc(x.dueTime)} น.)` : ''} · ${x.paused ? 'หยุดเตือนชั่วคราว' : diff < 0 ? `เลย ${-diff} วัน` : diff === 0 ? 'วันนี้' : `อีก ${diff} วัน`}</span>
            </span>
          </label>
          <select data-nt-remind="${esc(x.uidKey)}" aria-label="ระยะเวลาแจ้งเตือนล่วงหน้าสำหรับ ${esc(x.label)}" class="input !w-auto !px-2.5 text-xs">${REMIND_OPTIONS.map(([v, t]) => `<option value="${v}" ${x.remindDays === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
        </div>`;
      }).join('') || '<p class="text-xs text-slate-500 py-2">ยังไม่มีรายการที่มีวันครบกำหนดในบันทึกเตือนหรือสต๊อก</p>'}</div>
      <div class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 text-[11px] text-slate-500">
        <span>แจ้งเตือนแบบกำหนดเวลารายวัน 12:15 น. ต้องตั้งค่า Web Push + GitHub Actions ในหน้าตั้งค่า (ไม่รองรับ Push แบบเรียลไทม์รายนาทีเมื่อปิดเบราว์เซอร์)</span>
        <button type="button" data-page-go="settings" data-focus="st-push-card" class="btn btn-soft btn-sm min-h-[44px] text-xs">${iconSvg('notifications', { size: 14 })}<span>ตั้งค่าการแจ้งเตือน</span></button>
      </div>
    </section>
  </div>`;
}
