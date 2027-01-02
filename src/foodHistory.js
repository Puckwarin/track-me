import { createRecordRepository } from './repositories/recordRepository.js';
import { firestoreRecordStore } from './repositories/firestoreRecordStore.js';
import { state, getAuthEpoch, isAuthEpochCurrent } from './state.js';
import { $, addDays, esc, fmtDate, localDateStr, openModal, round1, toast } from './util.js';
import { getFoodRecordsInRange } from './foodService.js';
import { buildWeekStripRange, centerStripPill, weekNavBarHtml } from './ui.js';
import { iconSvg } from './icons.js';
import { MEAL_ICONS, MEAL_ORDER } from './foodConstants.js';
import { foodLogName, foodLogPortion, resolveRecordMealName } from './foodCalculations.js';
import { getMeals } from './profile.js';
import { guardPreviewWrite } from './preview.js';
import { isSessionTransitionError } from './batch.js';

const recordRepository = createRecordRepository(firestoreRecordStore);

export function openFoodHistorySearch() {
  const today = localDateStr();
  const targetDate = () => document.getElementById('f-date')?.value || today;
  let activeDate = targetDate();
  let rangeDays = 30;

  const m = openModal(`
    <div class="flex justify-between items-center gap-2 mb-3">
      <div>
        <h3 class="font-bold text-lg text-slate-800 inline-flex items-center gap-2">${iconSvg('search', { size: 18, className: 'text-brand' })}<span>ค้นหาประวัติอาหาร</span></h3>
        <p class="text-xs text-slate-500 mt-0.5">ดูย้อนหลังหรือคัดลอกมื้อที่เคยบันทึกไปยังวันที่เลือก (${esc(fmtDate(targetDate()))})</p>
      </div>
      <button data-close type="button" class="tm-modal-close shrink-0" aria-label="ปิด">${iconSvg('close', { size: 18 })}</button>
    </div>
    <div class="space-y-2.5 mb-3">
      <div class="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-2.5 items-end">
        <div>
          <label class="lbl" for="fh-q">ค้นหาชื่อเมนูหรือมื้ออาหาร</label>
          <input id="fh-q" class="input min-h-[44px]" placeholder="เช่น อกไก่, ข้าวสวย, มื้อเช้า">
        </div>
        <div>
          <label class="lbl" for="fh-range">ช่วงข้อมูล</label>
          <select id="fh-range" class="input min-h-[44px]">
            <option value="0">เฉพาะวันที่เลือก</option>
            <option value="7">7 วันล่าสุด</option>
            <option value="30" selected>30 วันล่าสุด</option>
          </select>
        </div>
      </div>
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-semibold text-slate-600">เลือกวันที่</span>
        <div class="ml-auto shrink-0">
          ${weekNavBarHtml({ isToday: activeDate === today, todayAttrs: 'id="fh-wk-now"', showArrows: false })}
        </div>
      </div>
      <div id="fh-week-strip" class="tm-week-strip tabular-nums" role="group" aria-label="เลือกวันที่แบบเลื่อนซ้ายขวา"></div>
    </div>
    <div id="fh-res" class="space-y-3 max-h-[58vh] overflow-y-auto pr-0.5 text-sm text-slate-500">กำลังโหลดประวัติอาหาร...</div>
  `, { size: 'xl' });

  let mealGroups = [];
  let flatRows = [];
  let lastRows = [];
  const collapsedDates = new Set();
  const collapsedMeals = new Set();

  let isCopying = false;
  const setCopyBusy = (busy, activeBtn = null) => {
    const resEl = $('#fh-res', m.el);
    if (!resEl) return;
    resEl.querySelectorAll('[data-copy-meal-idx], [data-copy-item-idx]').forEach(btn => {
      if (busy) {
        btn.dataset.wasDisabled = btn.disabled ? '1' : '0';
        btn.disabled = true;
      } else {
        btn.disabled = btn.dataset.wasDisabled === '1';
        delete btn.dataset.wasDisabled;
      }
    });
    if (activeBtn) {
      if (busy) {
        if (activeBtn.dataset.origHtml === undefined) activeBtn.dataset.origHtml = activeBtn.innerHTML;
        activeBtn.textContent = 'กำลังบันทึก...';
      } else if (activeBtn.dataset.origHtml !== undefined) {
        activeBtn.innerHTML = activeBtn.dataset.origHtml;
        delete activeBtn.dataset.origHtml;
      }
    }
  };

  const modalUid = state.uid;
  const modalEpoch = getAuthEpoch();

  const copyRecords = async (records, triggerBtn = null) => {
    if (isCopying) return;
    if (guardPreviewWrite('การคัดลอกประวัติอาหาร')) return;
    if (!modalUid || !records.length) return;
    if (!isAuthEpochCurrent(modalEpoch, modalUid)) {
      m.close();
      return;
    }
    const destDate = targetDate();
    const meals = getMeals();
    const fallbackMeal = meals[0] || { id: 'breakfast', name: MEAL_ORDER[0] };
    const now = new Date();
    const copies = records.map(src => {
      const rest = { ...src };
      delete rest.id;
      delete rest.createdAt;
      delete rest.updatedAt;
      const resolvedName = resolveRecordMealName(src, meals);
      const matchedMeal = meals.find(x => (src.mealId && x.id === src.mealId) || x.name === resolvedName || x.name === src.meal);
      const payload = {
        ...rest,
        date: destDate,
        mealId: matchedMeal?.id || src.mealId || fallbackMeal.id,
        meal: matchedMeal?.name || resolvedName || src.meal || fallbackMeal.name,
        createdAt: now,
        copiedFrom: src.date || destDate
      };
      return { ...payload, id: crypto.randomUUID(), schemaVersion: '1.0' };
    });
    isCopying = true;
    setCopyBusy(true, triggerBtn);
    try {
      for (let start = 0; start < copies.length; start += 450) {
        if (!isAuthEpochCurrent(modalEpoch, modalUid)) throw new Error('session_changed');
        await recordRepository.createMany(modalUid, 'food_records', copies.slice(start, start + 450));
      }
      if (!isAuthEpochCurrent(modalEpoch, modalUid)) {
        m.close();
        return;
      }
      toast(`คัดลอก ${records.length} รายการลงวันที่ ${fmtDate(destDate)} แล้ว`);
      m.close();
    } catch (err) {
      if (isSessionTransitionError(err) || !isAuthEpochCurrent(modalEpoch, modalUid)) {
        m.close();
        return;
      }
      toast('คัดลอกไม่สำเร็จ: ' + err.message, 'err');
    } finally {
      isCopying = false;
      setCopyBusy(false, triggerBtn);
    }
  };

  const renderGroups = rows => {
    const out = $('#fh-res', m.el);
    const prevScrollTop = out.scrollTop;
    lastRows = rows;
    mealGroups = [];
    flatRows = rows.slice(0, 150);
    if (!flatRows.length) {
      out.innerHTML = '<div class="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500">ไม่พบรายการที่ตรงกันในช่วงวันที่นี้</div>';
      return;
    }

    const byDate = new Map();
    for (const r of flatRows) {
      const d = r.date || '-';
      if (!byDate.has(d)) byDate.set(d, []);
      byDate.get(d).push(r);
    }

    const sortedDates = [...byDate.keys()].sort((a, b) => b.localeCompare(a));
    const allDatesCollapsed = sortedDates.length > 1 && sortedDates.every(d => collapsedDates.has(d));
    const html = [`
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-xs text-slate-500">พบทั้งหมด <b class="text-slate-700">${rows.length}</b> รายการ${rows.length > 150 ? ' (แสดง 150 รายการล่าสุด)' : ''}</p>
        ${sortedDates.length > 1 ? `<button type="button" data-fh-toggle-all-dates aria-expanded="${!allDatesCollapsed}" class="chip bg-slate-100 hover:bg-slate-200/70 text-slate-700 text-xs font-semibold min-h-[44px] px-3">${iconSvg(allDatesCollapsed ? 'chevron-down' : 'chevron-up', { size: 14 })}<span>${allDatesCollapsed ? 'ดูเพิ่มทุกวัน' : 'ซ่อนทุกวัน'}</span></button>` : ''}
      </div>`];

    const activeMeals = getMeals();
    const resolvedMeal = r => resolveRecordMealName(r, activeMeals) || 'ไม่ระบุมื้อ';

    for (const d of sortedDates) {
      const dayItems = byDate.get(d);
      const dayTotalKcal = Math.round(dayItems.reduce((s, r) => s + (Number(r.calories) || 0), 0));
      const mealsPresent = [...new Set(dayItems.map(resolvedMeal))].sort((a, b) => {
        const ia = MEAL_ORDER.indexOf(a);
        const ib = MEAL_ORDER.indexOf(b);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });
      const isDateCollapsed = collapsedDates.has(d);

      const mealsHtml = mealsPresent.map(mealName => {
        const mealRows = dayItems.filter(r => resolvedMeal(r) === mealName);
        const groupIdx = mealGroups.length;
        mealGroups.push(mealRows);
        const mealKcal = Math.round(mealRows.reduce((s, r) => s + (Number(r.calories) || 0), 0));
        const mealPro = round1(mealRows.reduce((s, r) => s + (Number(r.protein) || 0), 0));
        const mealIcon = MEAL_ICONS[mealName] || 'food';
        const mealKey = `${d}::${mealName}`;
        const isMealCollapsed = collapsedMeals.has(mealKey);

        return `
          <div class="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div class="bg-slate-50 ${isMealCollapsed ? '' : 'border-b border-slate-200'} px-2.5 sm:px-3.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
              <button type="button" data-fh-toggle-meal="${esc(mealKey)}" aria-expanded="${!isMealCollapsed}" aria-label="${isMealCollapsed ? 'ดูเพิ่ม' : 'ซ่อน'}${esc(mealName)} (${esc(fmtDate(d))})" class="flex items-center gap-2 min-w-0 flex-1 min-h-[44px] px-1.5 py-1 rounded-xl text-left hover:bg-slate-100/80 transition cursor-pointer">
                <span class="text-slate-500 shrink-0">${iconSvg(isMealCollapsed ? 'chevron-down' : 'chevron-up', { size: 16 })}</span>
                <span class="text-brand shrink-0">${iconSvg(mealIcon, { size: 15 })}</span>
                <span class="font-semibold text-sm text-slate-800 truncate">${esc(mealName)}</span>
                <span class="text-xs text-slate-500 tabular-nums truncate">${mealRows.length} รายการ · ${mealKcal.toLocaleString()} kcal · P ${mealPro}g</span>
              </button>
              <button type="button" data-copy-meal-idx="${groupIdx}" class="btn btn-ghost min-h-[44px] px-3 py-1.5 text-xs font-semibold shrink-0">${iconSvg('copy', { size: 14 })} คัดลอกมื้อนี้</button>
            </div>
            ${isMealCollapsed ? '' : `<div class="divide-y divide-slate-100">
              ${mealRows.map(r => {
                const rowIdx = flatRows.indexOf(r);
                const nameText = foodLogName(r.name);
                const portionText = foodLogPortion(r);
                return `
                  <div class="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div class="min-w-0 flex-1 space-y-0.5">
                      <p class="font-semibold text-sm text-slate-800 truncate">${esc(nameText)}</p>
                      <p class="text-xs text-slate-500 tabular-nums">
                        ${portionText ? `<span>${esc(portionText)} · </span>` : ''}
                        <b class="text-slate-700">${Math.round(r.calories || 0)} kcal</b> · P ${round1(r.protein || 0)}g · C ${round1(r.carbs || 0)}g · F ${round1(r.fat || 0)}g
                        ${r.sugar != null ? ` · S ${round1(r.sugar)}g` : ''}${r.sodium != null ? ` · So ${Math.round(r.sodium)}mg` : ''}
                      </p>
                    </div>
                    <button type="button" data-copy-item-idx="${rowIdx}" class="btn btn-ghost min-h-[44px] px-3 py-1.5 text-xs shrink-0 self-start sm:self-center">${iconSvg('plus', { size: 13 })} ใช้เมนูนี้</button>
                  </div>`;
              }).join('')}
            </div>`}
          </div>`;
      }).join('');

      html.push(`
        <section class="space-y-2">
          <button type="button" data-fh-toggle-date="${esc(d)}" aria-expanded="${!isDateCollapsed}" aria-label="${isDateCollapsed ? 'ดูเพิ่ม' : 'ซ่อน'}รายการวันที่ ${esc(fmtDate(d))}" class="w-full flex items-center justify-between gap-2 px-3 py-1.5 min-h-[44px] rounded-xl bg-slate-100/80 hover:bg-slate-100 border border-slate-200/80 text-left transition cursor-pointer">
            <span class="inline-flex items-center gap-2 min-w-0">
              <span class="text-slate-500 shrink-0">${iconSvg(isDateCollapsed ? 'chevron-down' : 'chevron-up', { size: 16 })}</span>
              <h4 class="text-xs font-bold text-slate-700 truncate">${esc(fmtDate(d))} <span class="font-normal text-slate-400">(${esc(d)})</span></h4>
            </span>
            <span class="text-xs font-semibold text-slate-600 tabular-nums shrink-0">${mealsPresent.length} มื้อ · รวม ${dayTotalKcal.toLocaleString()} kcal</span>
          </button>
          ${isDateCollapsed ? '' : `<div class="space-y-2">${mealsHtml}</div>`}
        </section>`);
    }

    out.innerHTML = html.join('');
    out.scrollTop = prevScrollTop;
  };

  const renderStrip = (centerMode = false) => {
    const wkNowBtn = $('#fh-wk-now', m.el);
    if (wkNowBtn) wkNowBtn.classList.toggle('is-current', activeDate === today);
    const stripEl = $('#fh-week-strip', m.el);
    if (!stripEl) return;
    const prevScroll = stripEl.scrollLeft;
    const hadPills = stripEl.children.length > 0;
    const stripDays = buildWeekStripRange(today, activeDate);
    stripEl.innerHTML = stripDays.map(day => {
      const active = day.date === activeDate;
      return `<button type="button" data-fh-day="${day.date}" aria-pressed="${active}" aria-label="${esc(day.date)}" class="tm-day-pill ${active ? 'is-active' : ''} ${day.isToday ? 'is-today' : ''}"><span class="tm-day-dow">${day.dow}</span><span class="tm-day-num">${day.dayNum}</span></button>`;
    }).join('');
    if (!hadPills || centerMode === true || centerMode === 'auto') {
      centerStripPill(stripEl, '.is-active', { behavior: 'auto' });
    } else if (centerMode === 'smooth') {
      centerStripPill(stripEl, '.is-active', { behavior: 'smooth' });
    } else if (prevScroll > 0) {
      stripEl.scrollLeft = prevScroll;
    }
  };

  let searchTimer = null;
  const search = async () => {
    if (!isAuthEpochCurrent(modalEpoch, modalUid)) { m.close(); return; }
    const q = $('#fh-q', m.el).value.trim().toLowerCase();
    const to = activeDate;
    const from = rangeDays === 0 ? activeDate : addDays(activeDate, -rangeDays);
    const out = $('#fh-res', m.el);
    out.textContent = 'กำลังค้นหา...';
    try {
      const snap = await getFoodRecordsInRange(modalUid, from, to);
      if (!isAuthEpochCurrent(modalEpoch, modalUid)) { m.close(); return; }
      const activeMeals = getMeals();
      const rows = snap.docs
        .map(d => d.data())
        .filter(r => {
          if (!q) return true;
          const resolved = resolveRecordMealName(r, activeMeals);
          return String(r.name || '').toLowerCase().includes(q)
            || String(r.meal || '').toLowerCase().includes(q)
            || String(resolved || '').toLowerCase().includes(q);
        })
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      renderGroups(rows);
    } catch (err) {
      if (!isAuthEpochCurrent(modalEpoch, modalUid)) { m.close(); return; }
      out.textContent = 'ค้นหาไม่สำเร็จ: ' + err.message;
    }
  };

  $('#fh-res', m.el).addEventListener('click', e => {
    const toggleAllBtn = e.target.closest('[data-fh-toggle-all-dates]');
    if (toggleAllBtn) {
      const datesInView = [...new Set(flatRows.map(r => r.date || '-'))];
      const allCollapsed = datesInView.length > 0 && datesInView.every(d => collapsedDates.has(d));
      if (allCollapsed) datesInView.forEach(d => collapsedDates.delete(d));
      else datesInView.forEach(d => collapsedDates.add(d));
      renderGroups(lastRows);
      return;
    }
    const toggleDateBtn = e.target.closest('[data-fh-toggle-date]');
    if (toggleDateBtn) {
      const d = toggleDateBtn.dataset.fhToggleDate;
      if (collapsedDates.has(d)) collapsedDates.delete(d);
      else collapsedDates.add(d);
      renderGroups(lastRows);
      return;
    }
    const toggleMealBtn = e.target.closest('[data-fh-toggle-meal]');
    if (toggleMealBtn) {
      const key = toggleMealBtn.dataset.fhToggleMeal;
      if (collapsedMeals.has(key)) collapsedMeals.delete(key);
      else collapsedMeals.add(key);
      renderGroups(lastRows);
      return;
    }
    const mealBtn = e.target.closest('[data-copy-meal-idx]');
    if (mealBtn) {
      const group = mealGroups[Number(mealBtn.dataset.copyMealIdx)];
      if (group?.length) void copyRecords(group, mealBtn);
      return;
    }
    const itemBtn = e.target.closest('[data-copy-item-idx]');
    if (itemBtn) {
      const row = flatRows[Number(itemBtn.dataset.copyItemIdx)];
      if (row) void copyRecords([row], itemBtn);
    }
  });
  $('#fh-wk-now', m.el)?.addEventListener('click', () => {
    if (activeDate !== today) {
      activeDate = today;
      renderStrip('smooth');
      search();
    } else {
      renderStrip('smooth');
    }
  });
  $('#fh-week-strip', m.el).addEventListener('click', e => {
    const b = e.target.closest('[data-fh-day]');
    if (!b) return;
    activeDate = b.dataset.fhDay;
    if (rangeDays !== 0) {
      rangeDays = 0;
      $('#fh-range', m.el).value = '0';
    }
    renderStrip(false);
    search();
  });
  $('#fh-range', m.el).addEventListener('change', e => {
    rangeDays = Number(e.target.value);
    search();
  });
  $('#fh-q', m.el).addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(search, 220);
  });
  $('#fh-q', m.el).addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(searchTimer); search(); } });
  renderStrip(true);
  search();
}
