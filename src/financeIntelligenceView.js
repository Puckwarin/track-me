import { esc } from './util.js';
import { iconSvg } from './icons.js';

function severityIcon(severity) {
  if (severity === 'over' || severity === 'warn') return 'alert';
  if (severity === 'good') return 'check-circle';
  return 'info';
}

function actionButtonHtml(action, label) {
  if (!action) return '';
  if (action.type === 'open_budget') {
    const monthAttr = action.month ? ` data-open-budget-month="${esc(action.month)}"` : '';
    return `<button type="button" class="fi-action-link" data-open-budget-tab="budget"${monthAttr}>จัดการงบ →</button>`;
  }
  if (action.type === 'open_goals') {
    return `<button type="button" class="fi-action-link" data-open-budget-tab="goals">ดูเป้าหมาย →</button>`;
  }
  if (action.type === 'open_reports') {
    return `<button type="button" class="fi-action-link" data-intel-action="open_reports">ดูรายงาน →</button>`;
  }
  if (action.type === 'open_history' && action.cat) {
    return `<button type="button" class="fi-action-link"
      data-intel-action="open_history"
      data-intel-cat="${esc(action.cat)}"
      data-intel-raw="${esc((action.rawCategories || [action.cat]).join('||'))}"
      data-intel-start="${esc(action.start || '')}"
      data-intel-end="${esc(action.end || '')}"
      data-intel-label="${esc(action.label || '')}">${esc(label || 'ดูรายการ →')}</button>`;
  }
  return '';
}

/**
 * Shared Pastel Blue Financial Insights card renderer for Dashboard, Reports, Budgets & Goals.
 * Explicitly labels computed insights as calculated from real data (separate from AI-generated prose).
 */
export function renderFinancialInsightsCardHtml({
  intelligence,
  title = 'Financial Insights — ข้อสังเกตอัจฉริยะ',
  subtitle = '',
  filterCategories = null, // optional array e.g. ['budget'], ['goal'], ['spending']
  maxInsights = 4,
  maxRecommendations = 3,
  askPrompts = [],
  dataTestAttr = 'data-fin-intelligence-card',
  emptyText = 'ยังไม่มีข้อมูลเพียงพอสำหรับวิเคราะห์เชิงลึก บันทึกรายการ งบประมาณ หรือเป้าหมายเพิ่มเพื่อให้ระบบสรุปประเด็นสำคัญ'
} = {}) {
  if (!intelligence) return '';

  const allInsights = Array.isArray(intelligence.insights) ? intelligence.insights : [];
  const allRecs = Array.isArray(intelligence.recommendations) ? intelligence.recommendations : [];
  const insights = Array.isArray(filterCategories)
    ? allInsights.filter(i => filterCategories.includes(i.category)).slice(0, maxInsights)
    : allInsights.slice(0, maxInsights);
  const recs = Array.isArray(filterCategories)
    ? allRecs.filter(r => filterCategories.includes(r.category)).slice(0, maxRecommendations)
    : allRecs.slice(0, maxRecommendations);

  if (!insights.length && !recs.length && !askPrompts.length) return '';

  const insightsHtml = insights.length
    ? `<div class="fi-list">
        ${insights.map(ins => `
          <article class="fi-item is-${esc(ins.severity || 'info')}">
            <span class="fi-item-ico" aria-hidden="true">${iconSvg(severityIcon(ins.severity), { size: 15 })}</span>
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="flex flex-wrap items-baseline justify-between gap-1.5">
                <h5 class="text-xs sm:text-sm font-bold text-slate-800">${esc(ins.title)}</h5>
                ${ins.metric ? `<span class="fi-metric tabular-nums">${esc(ins.metric)}</span>` : ''}
              </div>
              <p class="text-xs text-slate-600 leading-relaxed">${esc(ins.detail)}</p>
              <div class="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <span class="fi-origin-note">คำนวณจากระบบ</span>
                ${actionButtonHtml(ins.action)}
              </div>
            </div>
          </article>`).join('')}
      </div>`
    : `<p class="text-xs text-slate-500 py-2">${esc(emptyText)}</p>`;

  const recsHtml = recs.length
    ? `<div class="fi-recs space-y-2 pt-2 border-t border-slate-100">
        <p class="text-[11px] font-bold text-slate-700">คำแนะนำที่นำไปปฏิบัติได้</p>
        ${recs.map(r => `
          <div class="fi-rec-row">
            <div class="min-w-0 flex-1 space-y-0.5">
              <p class="text-xs font-bold text-slate-800">${esc(r.title)}</p>
              <p class="text-[11px] text-slate-600"><b>เหตุผล:</b> ${esc(r.reason)}</p>
              <p class="text-[11px] text-brand-dark"><b>แนวทาง:</b> ${esc(r.suggestion)}</p>
            </div>
            <div class="shrink-0 self-end">${actionButtonHtml(r.action)}</div>
          </div>`).join('')}
      </div>`
    : '';

  const askBarHtml = askPrompts.length
    ? `<div class="fi-ask-bar pt-2 border-t border-slate-100">
        <span class="text-[11px] font-semibold text-slate-500 inline-flex items-center gap-1">${iconSvg('chat', { size: 13 })}<span>ถามผู้ช่วย AI:</span></span>
        <div class="flex flex-wrap gap-1.5">
          ${askPrompts.map(p => `
            <button type="button" class="fi-ask-chip" data-ai-ask="${esc(p)}" data-ai-source="${esc(intelligence.sourceLabel || '')}">
              ${esc(p)}
            </button>`).join('')}
        </div>
      </div>`
    : '';

  return `
    <section class="card space-y-3" ${dataTestAttr}>
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="min-w-0">
          <h4 class="font-bold text-slate-800 inline-flex items-center gap-1.5">
            ${iconSvg('sparkles', { size: 16, className: 'text-brand' })}
            <span>${esc(title)}</span>
          </h4>
          <p class="text-[11px] text-slate-500">${esc(subtitle || intelligence.sourceLabel || 'วิเคราะห์จากข้อมูลจริงในระบบ')}</p>
        </div>
        <span class="tm-badge tm-badge-info shrink-0">คำนวณจากข้อมูลจริง</span>
      </div>
      ${insightsHtml}
      ${recsHtml}
      ${askBarHtml}
    </section>`;
}
