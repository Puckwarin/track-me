import { updateDoc, writeBatch } from 'firebase/firestore';
import { db, userDoc } from './firestore.js';
import { state } from './state.js';
import { $, esc, fmtDate, localDateStr, daysBetween, toast, addMonthsLocal } from './util.js';
import { periodStats, REMIND_OPTIONS, remindLabel, getPeriodRemindDays, setPeriodRemindDays } from './periodStats.js';
import { syncPeriodRemindToPush } from './push.js';
import { resolveRuleNextDate } from './reminderParser.js';
import { iconBubble, iconSvg } from './icons.js';
import { guardPreviewWrite } from './preview.js';

let root;
const selectedKeys = new Set();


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
  if (pLead >= 0 && cycle?.next && localStorage.getItem('reminder_dismissed') !== cycle.next) {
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

// รายการนัดหมาย/แจ้งเตือนเฉพาะของ "วันนั้นๆ" สำหรับป้ายแจ้งเตือนด้านบนในหน้า Planner
export function remindersForDate(dateStr) {
  const rows = trackedSources().filter(x => x.date === dateStr);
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

export function mountReminders(el) {
  root = el;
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
    const [col, id] = single.dataset.ntRemind.split(':');
    const remindDays = Number(single.value);
    try {
      updateDoc(userDoc(state.uid, col, id), { remindDays, dismissedFor: null, updatedAt: new Date() })
        .catch(err => toast('อัปเดตไม่สำเร็จ: ' + err.message, 'err'));
      toast(`ตั้งเตือนเป็น “${remindLabel(remindDays)}”`);
    } catch (err) {
      toast('อัปเดตไม่สำเร็จ: ' + err.message, 'err');
    }
  }
}

async function onClick(e) {
  if (e.target.closest('#nt-notif-perm')) {
    if (!('Notification' in window)) {
      toast('เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน', 'warn');
      return;
    }
    if (Notification.permission === 'denied') {
      toast('การแจ้งเตือนถูกบล็อกอยู่ — กรุณาเปิดอนุญาตในการตั้งค่าเบราว์เซอร์สำหรับเว็บไซต์นี้', 'warn');
      return;
    }
    await Notification.requestPermission();
    renderReminders();
    return;
  }
  if (e.target.closest('#nt-period-dismiss')) {
    const cycle = periodStats(state.period || []);
    if (cycle?.next) {
      localStorage.setItem('reminder_dismissed', cycle.next);
      $('#reminder-banner')?.classList.add('hidden');
      void import('./period.js').then(m => m.checkReminder());
      renderReminders();
      toast('ปิดเตือนรอบเดือนรอบนี้แล้ว');
    }
    return;
  }
  if (e.target.closest('#nt-bulk-apply')) {
    if (guardPreviewWrite('การตั้งค่าแจ้งเตือนหลายรายการ')) return;
    const targets = trackedSources().filter(x => selectedKeys.has(x.uidKey));
    if (!targets.length) return;
    const remindDays = Number($('#nt-bulk-days', root).value);
    try {
      const commits = [];
      for (let i = 0; i < targets.length; i += 450) {
        const batch = writeBatch(db);
        targets.slice(i, i + 450).forEach(x => batch.update(userDoc(state.uid, x.col, x.id), { remindDays, dismissedFor: null, updatedAt: new Date() }));
        commits.push(batch.commit());
      }
      Promise.all(commits).catch(err => {
        targets.forEach(item => selectedKeys.add(item.uidKey));
        toast('ตั้งเตือนไม่สำเร็จ: ' + err.message, 'err');
        renderReminders();
      });
      selectedKeys.clear();
      toast(`ตั้งเตือน ${targets.length} รายการเป็น “${remindLabel(remindDays)}” แล้ว`);
      renderReminders();
    } catch (err) {
      toast('ตั้งเตือนไม่สำเร็จ: ' + err.message, 'err');
    }
    return;
  }
  const dismiss = e.target.closest('[data-nt-dismiss]');
  if (dismiss) {
    const key = dismiss.dataset.ntDismiss;
    if (key === 'period:next') {
      const cycle = periodStats(state.period || []);
      if (cycle?.next) localStorage.setItem('reminder_dismissed', cycle.next);
      $('#reminder-banner')?.classList.add('hidden');
      void import('./period.js').then(m => m.checkReminder());
      renderReminders();
      toast('รับทราบแจ้งเตือนรอบนี้แล้ว');
      return;
    }
    const r = collectReminders().find(x => x.uidKey === key);
    if (!r) return;
    if (guardPreviewWrite('การปิดแจ้งเตือนรายการนี้')) return;
    try {
      if (r.kind === 'low') {
        updateDoc(userDoc(state.uid, r.col, r.id), { lowDismissed: true, updatedAt: new Date() })
          .catch(err => toast('อัปเดตไม่สำเร็จ: ' + err.message, 'err'));
      } else {
        updateDoc(userDoc(state.uid, r.col, r.id), { dismissedFor: r.date, updatedAt: new Date() })
          .catch(err => toast('อัปเดตไม่สำเร็จ: ' + err.message, 'err'));
      }
      toast('ปิดแจ้งเตือนรายการนี้สำหรับรอบนี้แล้ว');
    } catch (err) {
      toast('อัปเดตไม่สำเร็จ: ' + err.message, 'err');
    }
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
  const sources = trackedSources();
  const validKeys = new Set(sources.map(x => x.uidKey));
  selectedKeys.forEach(k => { if (!validKeys.has(k)) selectedKeys.delete(k); });

  const cycle = periodStats(state.period || []);
  const pLead = getPeriodRemindDays();
  const pDismissed = cycle?.next && localStorage.getItem('reminder_dismissed') === cycle.next;
  const notifMeta = getNotifPermissionMeta('Notification' in window ? Notification.permission : 'unsupported');
  const notifState = notifMeta.stateText;

  const renderActiveCard = x => {
    const diff = daysBetween(today, x.date);
    const isOverdue = x.kind !== 'low' && diff < 0;
    const isToday = x.kind === 'low' || diff === 0;
    const when = x.kind === 'low' ? 'ถึงเกณฑ์เตือนสต๊อก' : diff < 0 ? `เลยกำหนด ${-diff} วัน` : diff === 0 ? 'ครบกำหนดวันนี้' : `อีก ${diff} วัน`;
    return `<article class="rounded-2xl border p-3 flex flex-wrap items-center justify-between gap-3 tabular-nums ${isOverdue ? 'border-rose-200 bg-rose-50/50' : isToday ? 'border-amber-200 bg-amber-50/45' : 'bg-slate-50 border-slate-100'}">
      <div class="flex gap-3 items-center min-w-0">
        ${iconBubble(x.iconKey || 'notifications', { small: true })}
        <div class="min-w-0">
          <b class="text-sm block truncate text-slate-800">${esc(x.label)}</b>
          <p class="text-xs text-slate-600 inline-flex flex-wrap items-center gap-1"><span>${esc(fmtDate(x.date))}</span>${x.dueTime ? `<span class="inline-flex items-center gap-0.5">· ${iconSvg('clock', { size: 12 })} ${esc(x.dueTime)} น.</span>` : ''}<span>· <span class="${isOverdue ? 'text-rose-700 font-semibold' : isToday ? 'text-amber-800 font-semibold' : ''}">${esc(when)}</span> · ${esc(x.detail)}</span></p>
        </div>
      </div>
      <button data-nt-dismiss="${esc(x.uidKey)}" class="chip min-h-[44px] bg-white border border-slate-200 text-slate-700 shrink-0">รับทราบ / ปิดรอบนี้</button>
    </article>`;
  };

  const urgentRows = active.filter(x => x.kind === 'low' || daysBetween(today, x.date) <= 0);
  const upcomingRows = active.filter(x => x.kind !== 'low' && daysBetween(today, x.date) > 0);
  const activeHtml = active.length
    ? `${urgentRows.length ? `<div class="space-y-2"><p class="text-xs font-semibold text-rose-700 inline-flex items-center gap-1">${iconSvg('zap', { size: 14 })}<span>เลยกำหนด / ถึงกำหนดวันนี้ (${urgentRows.length})</span></p>${urgentRows.map(renderActiveCard).join('')}</div>` : ''}
       ${upcomingRows.length ? `<div class="space-y-2 ${urgentRows.length ? 'pt-2 border-t border-slate-100' : ''}"><p class="text-xs font-semibold text-slate-600 inline-flex items-center gap-1">${iconSvg('weekly', { size: 14, className: 'text-brand' })}<span>กำลังจะถึงเร็ว ๆ นี้ (${upcomingRows.length})</span></p>${upcomingRows.map(renderActiveCard).join('')}</div>` : ''}`
    : '';

  const configHtml = sources.map(x => {
    const diff = daysBetween(today, x.date);
    return `<div class="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 flex flex-wrap items-center justify-between gap-2 tabular-nums">
      <label class="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1 min-h-[44px]">
        <input type="checkbox" data-nt-sel="${esc(x.uidKey)}" ${selectedKeys.has(x.uidKey) ? 'checked' : ''}>
        <span class="text-brand shrink-0">${iconSvg(x.iconKey || 'notifications', { size: 16 })}</span>
        <span class="min-w-0">
          <b class="text-xs sm:text-sm block truncate text-slate-800">${esc(x.label)}</b>
          <span class="text-[11px] text-slate-500">ครบกำหนด ${esc(fmtDate(x.date))}${x.dueTime ? ` (${esc(x.dueTime)} น.)` : ''} · ${diff < 0 ? `เลย ${-diff} วัน` : diff === 0 ? 'วันนี้' : `อีก ${diff} วัน`}</span>
        </span>
      </label>
      <select data-nt-remind="${esc(x.uidKey)}" aria-label="ระยะเวลาแจ้งเตือนล่วงหน้าสำหรับ ${esc(x.label)}" class="input !w-auto !px-2.5 text-xs">${REMIND_OPTIONS.map(([v, t]) => `<option value="${v}" ${x.remindDays === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
    </div>`;
  }).join('');

  root.innerHTML = `<div class="lg:col-span-3 space-y-5">
    <section class="card space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-lg font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('notifications', { size: 19, className: 'text-brand' })}<span>แจ้งเตือนที่ถึงกำหนด (${active.length})</span></h2>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" data-page-go="remind" class="btn btn-soft btn-sm min-h-[44px] text-xs">${iconSvg('plus', { size: 14 })}<span>เพิ่ม/จัดการรายการเตือน</span></button>
          <button type="button" data-page-go="settings" data-focus="st-push-card" class="btn btn-ghost btn-sm min-h-[44px] text-xs">${iconSvg('settings', { size: 14 })}<span>ตั้งค่าแจ้งเตือน 12:15 น.</span></button>
        </div>
      </div>
      <p class="text-xs text-slate-500">แสดงเฉพาะรายการที่อยู่ในช่วงแจ้งเตือนล่วงหน้าที่ตั้งค่าไว้ กด “รับทราบ / ปิดรอบนี้” เพื่อเคลียร์เลขบนกระดิ่งได้</p>
      <div class="space-y-3">${activeHtml || `<p class="rounded-2xl bg-ok-soft p-4 text-sm text-green-800 inline-flex items-center gap-2 w-full">${iconSvg('check-circle', { size: 17, className: 'text-emerald-700 shrink-0' })}<span>ยังไม่มีรายการแจ้งเตือนค้างอยู่</span></p>`}</div>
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
      <div class="space-y-2">${configHtml || '<p class="text-xs text-slate-500 py-2">ยังไม่มีรายการที่มีวันครบกำหนดในบันทึกเตือนหรือสต๊อก</p>'}</div>
      <div class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 text-[11px] text-slate-500">
        <span>รับแจ้งเตือนอัตโนมัติเวลา 12:15 น. แม้ไม่ได้เปิดแอปได้ในหน้าตั้งค่า</span>
        <button type="button" data-page-go="settings" data-focus="st-push-card" class="btn btn-soft btn-sm min-h-[44px] text-xs">${iconSvg('notifications', { size: 14 })}<span>ตั้งค่า Push 12:15 น.</span></button>
      </div>
    </section>
  </div>`;
}

