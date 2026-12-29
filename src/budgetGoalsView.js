import { esc, fmtDate, monthEndDate, shiftMonth } from './util.js';
import { iconSvg } from './icons.js';
import { emptyState, errorState, loadingState } from './ui.js';
import { formatMoneyTh } from './financeAnalytics.js';
import {
  GOAL_ENTRY_TYPES,
  formatMonthLabelTh
} from './budgetGoalsLogic.js';
import { renderFinancialInsightsCardHtml } from './financeIntelligenceView.js';

function statusBadgeHtml(status, label) {
  const cls = status === 'over'
    ? 'is-over'
    : status === 'near'
      ? 'is-near'
      : status === 'within'
        ? 'is-within'
        : 'is-unset';
  return `<span class="bp-status-badge ${cls}">${esc(label)}</span>`;
}

function progressBarHtml(progressPct, status) {
  const safePct = Math.max(0, Math.min(100, Number(progressPct) || 0));
  const cls = status === 'over'
    ? 'is-over'
    : status === 'near'
      ? 'is-near'
      : status === 'completed'
        ? 'is-completed'
        : 'is-within';
  return `<div class="bp-progress-track" role="progressbar" aria-valuenow="${Math.round(safePct)}" aria-valuemin="0" aria-valuemax="100">
    <span class="bp-progress-fill ${cls}" style="width:${safePct}%"></span>
  </div>`;
}

function renderBudgetViewHtml({ tracker, budgetMonth, isLoading, syncError, hasCachedData, intelligence = null }) {
  const prevMonth = shiftMonth(budgetMonth, -1);
  const nextMonth = shiftMonth(budgetMonth, 1);
  const prevLabel = formatMonthLabelTh(prevMonth, { long: false });
  const nextLabel = formatMonthLabelTh(nextMonth, { long: false });

  const monthBarHtml = `
    <div class="bp-month-bar" role="region" aria-label="เลือกเดือนงบประมาณ">
      <button type="button" class="btn btn-soft btn-sm min-h-[40px] !px-2.5 text-xs" data-bp-month-shift="-1" aria-label="ดูเดือนก่อนหน้า (${esc(prevLabel)})">
        ${iconSvg('chevron-left', { size: 15 })}<span class="hidden sm:inline">${esc(prevLabel)}</span>
      </button>
      <div class="flex flex-col items-center min-w-0">
        <span class="text-[10px] font-semibold uppercase tracking-wide text-slate-500">งบประมาณเดือน</span>
        <b class="text-sm sm:text-base text-slate-800 truncate">${esc(tracker.monthLabel)}</b>
      </div>
      <button type="button" class="btn btn-soft btn-sm min-h-[40px] !px-2.5 text-xs" data-bp-month-shift="1" aria-label="ดูเดือนถัดไป (${esc(nextLabel)})">
        <span class="hidden sm:inline">${esc(nextLabel)}</span>${iconSvg('chevron-right', { size: 15 })}
      </button>
    </div>`;

  if (isLoading) {
    return `${monthBarHtml}
      <div class="card" role="status" aria-live="polite">
        ${loadingState({ label: 'กำลังโหลดข้อมูลงบประมาณและการใช้จ่าย…' })}
      </div>`;
  }

  if (syncError && !hasCachedData) {
    return `${monthBarHtml}
      <div class="card" role="alert">
        ${errorState({ message: `โหลดข้อมูลงบประมาณไม่สำเร็จ (${syncError}) กรุณาตรวจสอบการเชื่อมต่อแล้วลองใหม่` })}
      </div>`;
  }

  const syncBanner = syncError
    ? `<div class="fin-sync-warn" role="status">${iconSvg('alert', { size: 15 })}<span>เชื่อมต่อเซิร์ฟเวอร์ขัดข้อง (${esc(syncError)}) — กำลังแสดงข้อมูลงบประมาณที่มีอยู่ในเครื่อง</span></div>`
    : '';

  const modeNoteHtml = tracker.isUsingDefaults
    ? `<div class="bp-info-banner" role="status">
        ${iconSvg('info', { size: 15, className: 'shrink-0 text-brand-dark' })}
        <span>กำลังแสดง<b>งบตั้งต้นเดิม</b> (ยังไม่ได้ปรับเฉพาะเดือนนี้) — เมื่อแก้ไขหรือคัดลอก ระบบจะบันทึกเป็นงบเฉพาะเดือน ${esc(tracker.monthLabel)}</span>
      </div>`
    : tracker.isMonthSpecific
      ? `<div class="bp-info-banner is-specific">
          ${iconSvg('check-circle', { size: 15, className: 'shrink-0 text-emerald-700' })}
          <span>กำลังใช้งาน<b>งบเฉพาะเดือน ${esc(tracker.monthLabel)}</b> — การแก้ไขจะไม่กระทบงบของเดือนอื่น</span>
        </div>`
      : '';

  const actionsHtml = `
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class="btn btn-primary btn-sm min-h-[40px] text-xs" data-bp-add-budget>
          ${iconSvg('plus', { size: 14 })}<span>เพิ่มงบหมวดหมู่</span>
        </button>
        <button type="button" class="btn btn-soft btn-sm min-h-[40px] text-xs" data-bp-set-overall>
          ${iconSvg('sliders', { size: 14 })}<span>${tracker.overallBudget !== null ? 'แก้ไขงบรวมเดือนนี้' : 'ตั้งงบรวมเดือนนี้'}</span>
        </button>
      </div>
      <button type="button" class="btn btn-ghost btn-sm min-h-[40px] text-xs text-brand-dark" data-bp-copy-prev>
        ${iconSvg('repeat', { size: 14 })}<span>คัดลอกจาก ${esc(prevLabel)}</span>
      </button>
    </div>`;

  const kpiStripHtml = `
    <div class="bp-kpi-grid tabular-nums">
      <div class="bp-kpi-card">
        <span class="bp-kpi-label">${tracker.overallBudget !== null ? 'งบรวมทั้งเดือน' : 'ผลรวมงบทุกหมวด'}</span>
        <b class="bp-kpi-val text-slate-800">${tracker.effectiveTotalBudget > 0 ? `฿${formatMoneyTh(tracker.effectiveTotalBudget)}` : '—'}</b>
        <span class="bp-kpi-sub">${tracker.overallBudget !== null ? `รวมงบหมวด ฿${formatMoneyTh(tracker.sumCategoryBudgets)}` : `${tracker.items.length} หมวดที่ตั้งงบ`}</span>
      </div>
      <div class="bp-kpi-card ${tracker.overallStatus === 'over' ? 'is-over' : ''}">
        <span class="bp-kpi-label">${tracker.overallBudget !== null ? 'รายจ่ายจริงทั้งเดือน' : 'ใช้จ่ายในหมวดที่ตั้งงบ'}</span>
        <b class="bp-kpi-val text-rose-800">฿${formatMoneyTh(tracker.effectiveTotalSpent)}</b>
        <span class="bp-kpi-sub">${tracker.monthExpenseCount} รายการ · ไม่รวมโอนเงิน</span>
      </div>
      <div class="bp-kpi-card ${tracker.overallStatus === 'over' ? 'is-over' : tracker.overallStatus === 'within' ? 'is-within' : ''}">
        <span class="bp-kpi-label">${tracker.totalOverAmount > 0 ? 'เกินงบประมาณ' : 'งบประมาณคงเหลือ'}</span>
        <b class="bp-kpi-val ${tracker.totalOverAmount > 0 ? 'text-rose-700' : 'text-emerald-800'}">
          ${tracker.effectiveTotalBudget > 0 ? `฿${formatMoneyTh(tracker.totalOverAmount > 0 ? tracker.totalOverAmount : tracker.totalRemaining)}` : '—'}
        </b>
        <span class="bp-kpi-sub">${tracker.effectiveTotalBudget > 0 ? `ใช้ไป ${tracker.totalUsedPct}%` : 'ยังไม่ได้ตั้งงบ'}</span>
      </div>
      <div class="bp-kpi-card">
        <span class="bp-kpi-label">สรุปสถานะหมวด</span>
        <b class="bp-kpi-val text-slate-800">${tracker.items.length ? `${tracker.withinCount} ปกติ` : '—'}</b>
        <span class="bp-kpi-sub">
          ${tracker.overCount > 0 ? `เกินงบ ${tracker.overCount}` : 'ไม่มีเกินงบ'} · ${tracker.nearCount > 0 ? `ใกล้เต็ม ${tracker.nearCount}` : 'ใกล้เต็ม 0'}
        </span>
      </div>
    </div>`;

  const overallCardHtml = tracker.overallBudget !== null
    ? `<div class="bp-overall-card ${tracker.overallStatus === 'over' ? 'is-over' : tracker.overallStatus === 'near' ? 'is-near' : ''} tabular-nums">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-sm font-bold text-slate-800">งบประมาณรวมทั้งเดือน</span>
            ${statusBadgeHtml(tracker.overallStatus, tracker.overallStatusLabel)}
          </div>
          <div class="flex items-center gap-1.5">
            <button type="button" class="btn btn-soft btn-sm !py-1 !px-2.5 text-[11px]" data-bp-set-overall>แก้ไข</button>
            <button type="button" class="btn btn-ghost btn-sm !py-1 !px-2 text-[11px] text-rose-700" data-bp-del-overall aria-label="ลบงบรวมเดือนนี้">ลบ</button>
          </div>
        </div>
        ${progressBarHtml(tracker.totalProgressPct, tracker.overallStatus)}
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span class="text-slate-600">ใช้ไป <b>฿${formatMoneyTh(tracker.effectiveTotalSpent)}</b> จาก <b>฿${formatMoneyTh(tracker.overallBudget)}</b> (${tracker.totalUsedPct}%)</span>
          <span class="font-semibold ${tracker.totalOverAmount > 0 ? 'text-rose-700' : 'text-emerald-700'}">
            ${tracker.totalOverAmount > 0 ? `เกินงบ ฿${formatMoneyTh(tracker.totalOverAmount)}` : `คงเหลือ ฿${formatMoneyTh(tracker.totalRemaining)}`}
          </span>
        </div>
      </div>`
    : '';

  const monthStart = `${tracker.month}-01`;
  const monthEnd = monthEndDate(tracker.month);

  const categoryCardsHtml = tracker.items.length
    ? `<div class="bp-cat-list">
        ${tracker.items.map(item => `
          <article class="bp-cat-card is-${esc(item.status)} tabular-nums" data-bp-cat="${esc(item.category)}">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span aria-hidden="true">${item.icon}</span>
                  <h4 class="text-sm font-bold text-slate-800 truncate">${esc(item.category)}</h4>
                  ${statusBadgeHtml(item.status, item.statusLabel)}
                  ${item.isDefault ? '<span class="bp-default-tag">ค่าตั้งต้น</span>' : ''}
                </div>
                <p class="text-[11px] text-slate-500 mt-0.5">${item.count} รายการในเดือนนี้ · งบตั้งไว้ ฿${formatMoneyTh(item.budget)}</p>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <button type="button" class="tm-row-action-btn" data-bp-edit-cat="${esc(item.category)}" data-bp-edit-amt="${item.budget}" aria-label="แก้ไขงบหมวด ${esc(item.category)}">
                  ${iconSvg('edit-square', { size: 14 })}<span>แก้ไข</span>
                </button>
                <button type="button" class="tm-row-action-btn is-del" data-bp-del-cat="${esc(item.category)}" data-bp-del-default="${item.isDefault ? '1' : '0'}" aria-label="ลบงบหมวด ${esc(item.category)}">
                  ${iconSvg('trash', { size: 14 })}<span>ลบ</span>
                </button>
              </div>
            </div>
            ${progressBarHtml(item.progressPct, item.status)}
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span class="text-slate-600">ใช้ไป <b class="${item.status === 'over' ? 'text-rose-700' : 'text-slate-800'}">฿${formatMoneyTh(item.spent)}</b> (${item.usedPct}%)</span>
              <span class="font-semibold ${item.status === 'over' ? 'text-rose-700' : item.status === 'near' ? 'text-amber-800' : 'text-emerald-700'}">
                ${item.status === 'over' ? `เกินงบ ฿${formatMoneyTh(item.overAmount)}` : `คงเหลือ ฿${formatMoneyTh(item.remaining)}`}
              </span>
            </div>
            <div class="flex justify-end pt-0.5">
              <button type="button" class="ov-card-link text-[11px]"
                data-bp-drill-cat="${esc(item.category)}"
                data-bp-drill-raw="${esc(item.rawCategories.join('||'))}"
                data-bp-drill-start="${esc(monthStart)}"
                data-bp-drill-end="${esc(monthEnd)}"
                data-bp-drill-label="${esc(tracker.monthLabel)}">
                ดูรายการหมวดนี้ (${item.count}) →
              </button>
            </div>
          </article>`).join('')}
      </div>`
    : `<div class="py-2">
        ${emptyState({
          icon: 'sliders',
          title: `ยังไม่ได้ตั้งงบประมาณสำหรับ${tracker.monthLabel}`,
          description: 'เริ่มเพิ่มงบตามหมวดหมู่หรือตั้งงบรวมทั้งเดือน เพื่อติดตามยอดใช้จ่าย คงเหลือ และแจ้งเตือนเมื่อใกล้เต็มงบ'
        })}
      </div>`;

  const unbudgetedHtml = tracker.unbudgeted.length
    ? `<section class="card space-y-3">
        <div>
          <h4 class="text-sm font-bold text-slate-800">หมวดที่มีรายจ่ายแต่ยังไม่ได้ตั้งงบ (${tracker.unbudgeted.length})</h4>
          <p class="text-[11px] text-slate-500">แตะ “ตั้งงบ” เพื่อเริ่มติดตามวงเงินหมวดนั้น หรือดูรายการในประวัติ</p>
        </div>
        <div class="space-y-2">
          ${tracker.unbudgeted.map(u => `
            <div class="bp-unbudgeted-row tabular-nums">
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                  <span aria-hidden="true">${u.icon}</span>
                  <span class="truncate">${esc(u.category)}</span>
                </div>
                <p class="text-[11px] text-slate-500">ใช้ไป ฿${formatMoneyTh(u.spent)} (${u.count} รายการ)</p>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" class="btn btn-soft btn-sm !py-1 !px-2.5 text-[11px]"
                  data-bp-drill-cat="${esc(u.category)}"
                  data-bp-drill-raw="${esc(u.rawCategories.join('||'))}"
                  data-bp-drill-start="${esc(monthStart)}"
                  data-bp-drill-end="${esc(monthEnd)}"
                  data-bp-drill-label="${esc(tracker.monthLabel)}">ดูรายการ</button>
                <button type="button" class="btn btn-primary btn-sm !py-1 !px-2.5 text-[11px]" data-bp-quick-cat="${esc(u.category)}" data-bp-quick-amt="${u.spent}">ตั้งงบ</button>
              </div>
            </div>`).join('')}
        </div>
      </section>`
    : '';

  const transferNote = tracker.transferCountExcluded > 0
    ? `<p class="text-[11px] text-slate-500">หมายเหตุ: ไม่นับรายการโอนระหว่างบัญชี (${tracker.transferCountExcluded} รายการ) และรายรับในการคำนวณงบประมาณ</p>`
    : '';

  return `
    ${monthBarHtml}
    ${syncBanner}
    <section class="card space-y-4">
      ${modeNoteHtml}
      ${actionsHtml}
      ${kpiStripHtml}
      ${overallCardHtml}
      ${categoryCardsHtml}
      ${transferNote}
    </section>
    ${unbudgetedHtml}
    ${intelligence ? renderFinancialInsightsCardHtml({
      intelligence,
      title: 'คำแนะนำงบประมาณอัจฉริยะ',
      subtitle: `วิเคราะห์จากงบประมาณและรายจ่ายจริง${tracker.monthLabel ? ` · ${tracker.monthLabel}` : ''} (ระบบไม่แก้งบให้อัตโนมัติ)`,
      filterCategories: ['budget'],
      maxInsights: 4,
      maxRecommendations: 3,
      dataTestAttr: 'data-bp-intelligence-card',
      emptyText: 'ยังไม่พบหมวดที่ใกล้เต็มหรือเกินงบในเดือนนี้ ทุกหมวดที่ตั้งงบยังอยู่ในเกณฑ์ปกติ',
      askPrompts: ['มีหมวดไหนใกล้เกินงบบ้าง?', 'ถ้าต้องการลดรายจ่าย ควรเริ่มจากหมวดไหน?']
    }) : ''}`;
}

function renderGoalCard(goal) {
  const isArchived = goal.status === 'archived';
  const statusChip = goal.isCompleted
    ? '<span class="bp-status-badge is-completed">บรรลุเป้าหมายแล้ว</span>'
    : isArchived
      ? '<span class="bp-status-badge is-unset">เก็บถาวร</span>'
      : goal.isOverdue
        ? '<span class="bp-status-badge is-over">เลยกำหนด</span>'
        : '<span class="bp-status-badge is-within">กำลังออม</span>';

  const dateLine = goal.nextDate
    ? `<p class="text-[11px] text-slate-500">
        เป้าหมายวันที่ ${esc(fmtDate(goal.nextDate))}${goal.timeStatusLabel ? ` · <b>${esc(goal.timeStatusLabel)}</b>` : ''}
        ${!goal.isCompleted && !goal.isOverdue && goal.suggestedPerMonth ? ` · เฉลี่ย ~฿${formatMoneyTh(goal.suggestedPerMonth)}/เดือน` : ''}
      </p>`
    : '<p class="text-[11px] text-slate-500">ไม่กำหนดวันเป้าหมาย</p>';

  return `
    <article class="gl-card ${goal.isCompleted ? 'is-completed' : ''} ${isArchived ? 'is-archived' : ''} tabular-nums" data-gl-card="${esc(goal.planId)}">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="min-w-0 flex-1 space-y-0.5">
          <div class="flex flex-wrap items-center gap-1.5">
            <h4 class="text-sm sm:text-base font-bold text-slate-800 truncate">${esc(goal.name)}</h4>
            ${statusChip}
          </div>
          ${dateLine}
          ${goal.note ? `<p class="text-xs text-slate-600 mt-0.5">${esc(goal.note)}</p>` : ''}
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" class="tm-row-action-btn" data-gl-edit="${esc(goal.planId)}" aria-label="แก้ไขเป้าหมาย ${esc(goal.name)}">
            ${iconSvg('edit-square', { size: 14 })}<span>แก้ไข</span>
          </button>
          <button type="button" class="tm-row-action-btn is-del" data-gl-delete="${esc(goal.planId)}" aria-label="ลบเป้าหมาย ${esc(goal.name)}">
            ${iconSvg('trash', { size: 14 })}<span>ลบ</span>
          </button>
        </div>
      </div>

      ${progressBarHtml(goal.progressPct, goal.isCompleted ? 'completed' : 'within')}

      <div class="flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <span class="text-slate-700">บันทึกออมแล้ว <b class="text-sm text-brand-dark">฿${formatMoneyTh(goal.savedAmount)}</b> / ฿${formatMoneyTh(goal.targetAmount)} (${goal.rawPct}%)</span>
        <span class="font-semibold ${goal.isCompleted ? 'text-emerald-700' : 'text-slate-600'}">
          ${goal.isCompleted
            ? (goal.overSavedAmount > 0 ? `เกินเป้า +฿${formatMoneyTh(goal.overSavedAmount)}` : 'ครบเป้าหมายแล้ว')
            : `เหลืออีก ฿${formatMoneyTh(goal.remainingAmount)}`}
        </span>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
        <div class="flex flex-wrap items-center gap-1.5">
          ${!isArchived ? `
            <button type="button" class="btn btn-primary btn-sm !py-1.5 !px-3 text-xs min-h-[38px]" data-gl-add-entry="${esc(goal.planId)}" data-gl-entry-type="contribution">
              ${iconSvg('plus', { size: 13 })}<span>ออมเพิ่ม</span>
            </button>
            <button type="button" class="btn btn-soft btn-sm !py-1.5 !px-2.5 text-xs min-h-[38px]" data-gl-add-entry="${esc(goal.planId)}" data-gl-entry-type="withdrawal">
              ถอน/ปรับยอด
            </button>` : ''}
          <button type="button" class="btn btn-ghost btn-sm !py-1.5 !px-2.5 text-xs min-h-[38px]" data-gl-history="${esc(goal.planId)}">
            ประวัติ (${goal.entryCount})
          </button>
        </div>
        <button type="button" class="btn btn-ghost btn-sm !py-1.5 !px-2.5 text-[11px] text-slate-600 min-h-[38px]" data-gl-toggle-archive="${esc(goal.planId)}">
          ${isArchived ? 'กู้คืนเป้าหมาย' : 'เก็บถาวร'}
        </button>
      </div>
    </article>`;
}

function renderGoalsViewHtml({ goalsSummary, goalFilter = 'active', isLoading, syncError, hasCachedData, intelligence = null }) {
  if (isLoading) {
    return `<div class="card" role="status" aria-live="polite">
      ${loadingState({ label: 'กำลังโหลดเป้าหมายการออมของคุณ…' })}
    </div>`;
  }

  if (syncError && !hasCachedData) {
    return `<div class="card" role="alert">
      ${errorState({ message: `โหลดข้อมูลเป้าหมายไม่สำเร็จ (${syncError}) กรุณาตรวจสอบการเชื่อมต่อแล้วลองใหม่` })}
    </div>`;
  }

  const syncBanner = syncError
    ? `<div class="fin-sync-warn" role="status">${iconSvg('alert', { size: 15 })}<span>เชื่อมต่อเซิร์ฟเวอร์ขัดข้อง (${esc(syncError)}) — กำลังแสดงข้อมูลที่มีอยู่ในเครื่อง</span></div>`
    : '';

  const showArchived = goalFilter === 'archived';
  const list = showArchived ? goalsSummary.archived : goalsSummary.active;

  const disclaimerHtml = `
    <div class="bp-info-banner" role="note">
      ${iconSvg('info', { size: 15, className: 'shrink-0 text-brand-dark' })}
      <span><b>หมายเหตุ:</b> ยอดออมในหน้านี้คำนวณจากรายการที่บันทึกด้วยตนเองเท่านั้น ไม่เชื่อมหรือแสดงแทนยอดเงินในบัญชีธนาคารจริง</span>
    </div>`;

  const kpiHtml = `
    <div class="bp-kpi-grid tabular-nums">
      <div class="bp-kpi-card">
        <span class="bp-kpi-label">เป้าหมายที่กำลังทำ</span>
        <b class="bp-kpi-val text-slate-800">${goalsSummary.activeCount}</b>
        <span class="bp-kpi-sub">เก็บถาวร ${goalsSummary.archivedCount} รายการ</span>
      </div>
      <div class="bp-kpi-card is-within">
        <span class="bp-kpi-label">ยอดออมที่บันทึกแล้ว</span>
        <b class="bp-kpi-val text-emerald-800">฿${formatMoneyTh(goalsSummary.totalSavedActive)}</b>
        <span class="bp-kpi-sub">ความคืบหน้ารวม ${goalsSummary.overallPct}%</span>
      </div>
      <div class="bp-kpi-card">
        <span class="bp-kpi-label">เป้าหมายรวม</span>
        <b class="bp-kpi-val text-slate-800">฿${formatMoneyTh(goalsSummary.totalTargetActive)}</b>
        <span class="bp-kpi-sub">เหลืออีก ฿${formatMoneyTh(goalsSummary.totalRemainingActive)}</span>
      </div>
      <div class="bp-kpi-card">
        <span class="bp-kpi-label">บรรลุเป้าหมายแล้ว</span>
        <b class="bp-kpi-val text-brand-dark">${goalsSummary.completedCount}</b>
        <span class="bp-kpi-sub">จากเป้าหมายที่ใช้งานอยู่</span>
      </div>
    </div>`;

  const headerBar = `
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="tm-seg tm-seg--2 fin-chart-seg" role="tablist" aria-label="กรองสถานะเป้าหมาย">
        <button type="button" role="tab" data-gl-filter="active" aria-selected="${!showArchived}" class="tm-seg-btn${!showArchived ? ' is-active' : ''}">กำลังทำ (${goalsSummary.activeCount})</button>
        <button type="button" role="tab" data-gl-filter="archived" aria-selected="${showArchived}" class="tm-seg-btn${showArchived ? ' is-active' : ''}">เก็บถาวร (${goalsSummary.archivedCount})</button>
      </div>
      <button type="button" class="btn btn-primary btn-sm min-h-[40px] text-xs" data-gl-new>
        ${iconSvg('plus', { size: 14 })}<span>สร้างเป้าหมายใหม่</span>
      </button>
    </div>`;

  const listHtml = list.length
    ? `<div class="gl-list">${list.map(renderGoalCard).join('')}</div>`
    : `<div class="py-2">
        ${emptyState({
          icon: 'sparkles',
          title: showArchived ? 'ยังไม่มีเป้าหมายที่เก็บถาวร' : 'ยังไม่ได้สร้างเป้าหมายการออม',
          description: showArchived
            ? 'เป้าหมายที่คุณกดเก็บถาวรจะถูกย้ายมาเก็บไว้ที่นี่พร้อมประวัติการออมครบถ้วน'
            : 'สร้างเป้าหมายการออมแรกของคุณ เช่น เงินสำรองฉุกเฉิน หรือทริปท่องเที่ยว เพื่อติดตามความคืบหน้าได้ชัดเจน'
        })}
      </div>`;

  return `
    ${syncBanner}
    <section class="card space-y-4">
      ${disclaimerHtml}
      ${headerBar}
      ${kpiHtml}
      ${listHtml}
    </section>
    ${intelligence ? renderFinancialInsightsCardHtml({
      intelligence,
      title: 'วิเคราะห์ความคืบหน้าการออม',
      subtitle: 'คำนวณจากสมุดบันทึกเป้าหมายการออมเท่านั้น แยกจากยอดเงินในบัญชีธนาคารจริง',
      filterCategories: ['goal'],
      maxInsights: 4,
      maxRecommendations: 3,
      dataTestAttr: 'data-gl-intelligence-card',
      emptyText: 'เมื่อมีประวัติการออมมากขึ้น ระบบจะวิเคราะห์อัตราออมเฉลี่ยและเตือนเป้าหมายที่อาจไม่ทันกำหนดให้อัตโนมัติ',
      askPrompts: ['เป้าหมายการออมของฉันคืบหน้าไปเท่าไหร่?', 'เดือนนี้ฉันมีเงินเหลือหลังหักรายจ่ายเท่าไหร่?']
    }) : ''}`;
}

export function buildBudgetPlannerHtml({
  subTab = 'budget',
  budgetMonth,
  tracker,
  goalsSummary,
  goalFilter = 'active',
  isLoading = false,
  syncError = null,
  hasCachedData = false,
  intelligence = null
} = {}) {
  const isGoals = subTab === 'goals';
  const subNavHtml = `
    <div class="fin-toolbar" role="region" aria-label="สลับระหว่างงบประมาณและเป้าหมายการออม">
      <div class="tm-seg tm-seg--2 w-full sm:w-auto sm:min-w-[20rem]" role="tablist" aria-label="เมนูงบประมาณและเป้าหมาย">
        <button type="button" role="tab" data-bp-subtab="budget" aria-selected="${!isGoals}" class="tm-seg-btn${!isGoals ? ' is-active' : ''}">งบรายเดือน & ติดตาม</button>
        <button type="button" role="tab" data-bp-subtab="goals" aria-selected="${isGoals}" class="tm-seg-btn${isGoals ? ' is-active' : ''}">เป้าหมายการออม (${goalsSummary.activeCount})</button>
      </div>
    </div>`;

  const bodyHtml = isGoals
    ? renderGoalsViewHtml({ goalsSummary, goalFilter, isLoading, syncError, hasCachedData, intelligence })
    : renderBudgetViewHtml({ tracker, budgetMonth, isLoading, syncError, hasCachedData, intelligence });

  return `${subNavHtml}${bodyHtml}`;
}

export function renderGoalHistoryRowsHtml(goal) {
  if (!goal.entries || !goal.entries.length) {
    return '<p class="text-xs text-slate-500 text-center py-6">ยังไม่มีประวัติการออมหรือถอนในเป้าหมายนี้</p>';
  }
  return goal.entries.map(entry => {
    const meta = GOAL_ENTRY_TYPES[entry.type] || GOAL_ENTRY_TYPES.contribution;
    const isIn = meta.sign >= 0;
    return `
      <div class="gl-entry-row tabular-nums">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="tx-type-badge ${isIn ? 'is-income' : 'is-expense'}">${esc(meta.label)}</span>
            <span class="text-xs font-semibold text-slate-700">${esc(fmtDate(entry.date))}</span>
          </div>
          ${entry.note ? `<p class="text-[11px] text-slate-500 mt-0.5 truncate">${esc(entry.note)}</p>` : ''}
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <b class="text-sm ${isIn ? 'text-emerald-700' : 'text-rose-700'}">${isIn ? '+' : '-'}฿${formatMoneyTh(entry.amount)}</b>
          <button type="button" class="tm-row-action-btn is-del" data-gl-entry-del="${esc(entry.id)}" aria-label="ลบรายการ ${esc(meta.label)} ${formatMoneyTh(entry.amount)} บาท">
            ${iconSvg('trash', { size: 13 })}
          </button>
        </div>
      </div>`;
  }).join('');
}
