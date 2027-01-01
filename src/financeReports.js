import { esc } from './util.js';
import { iconSvg } from './icons.js';
import { bindChartInspector, detailsToggleHtml, emptyState, errorState, loadingState } from './ui.js';
import { getChartPalette } from './chartPrimitives.js';
import { formatMoneyTh } from './financeAnalytics.js';
import { REPORT_PERIODS, buildFinancialReportData } from './financeReportsAnalytics.js';
import { renderFinancialInsightsCardHtml } from './financeIntelligenceView.js';

function formatAxisTick(val) {
  const n = Number(val) || 0;
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1000000) return `${sign}${(abs / 1000000).toFixed(1)}M`;
  if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1)}k`;
  return `${sign}${Math.round(abs)}`;
}

function renderDeltaText(delta, deltaPct, { invertTone = false, showZeroHint = true } = {}) {
  if (deltaPct === null) {
    return showZeroHint
      ? '<span class="rep-delta is-neutral">ไม่มีข้อมูลช่วงก่อน</span>'
      : '<span class="rep-delta is-neutral">—</span>';
  }
  if (Math.abs(deltaPct) < 0.5) {
    return '<span class="rep-delta is-neutral">≈ เท่าเดิม (0%)</span>';
  }
  const isUp = delta > 0;
  const good = invertTone ? !isUp : isUp;
  const cls = good ? 'is-good' : 'is-warn';
  const arrow = isUp ? '↑' : '↓';
  const sign = isUp ? '+' : '';
  return `<span class="rep-delta ${cls}">${arrow} ${sign}${deltaPct}%</span>`;
}

function renderAbsDelta(delta) {
  if (!Number.isFinite(delta) || Math.abs(delta) < 0.005) return '฿0';
  return `${delta > 0 ? '+' : '-'}฿${formatMoneyTh(Math.abs(delta))}`;
}

function renderIncomeExpenseTrendSvg(series, palette) {
  const hasAny = series.some(b => b.income > 0 || b.expense > 0);
  if (!hasAny) {
    return '<p class="text-xs text-slate-500 py-8 text-center">ยังไม่มีข้อมูลรายรับ–รายจ่ายสำหรับสร้างกราฟในช่วงเวลานี้</p>';
  }

  const width = 600;
  const height = 210;
  const padL = 52;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxVal = Math.max(...series.flatMap(b => [b.income, b.expense]), 1);
  const yAt = v => padT + plotH - (Math.max(0, v) / maxVal) * plotH;
  const zeroY = yAt(0);
  const n = Math.max(1, series.length);
  const slotW = plotW / n;
  const pairW = Math.min(44, Math.max(6, slotW * 0.7));
  const barW = Math.max(2, (pairW - 2) / 2);

  const gridHtml = [maxVal, maxVal / 2, 0].map(val => {
    const y = yAt(val).toFixed(1);
    return `<line x1="${padL}" x2="${width - padR}" y1="${y}" y2="${y}" stroke="${palette.trackEmpty}" stroke-width="1" stroke-dasharray="${val === 0 ? '' : '3 3'}"/>
      <text x="${padL - 7}" y="${(Number(y) + 3.5).toFixed(1)}" font-size="10" fill="${palette.axis}" text-anchor="end">${esc(formatAxisTick(val))}</text>`;
  }).join('');

  const barsHtml = series.map((b, i) => {
    const startX = padL + i * slotW + (slotW - pairW) / 2;
    const incY = yAt(b.income);
    const expY = yAt(b.expense);
    const showX = n <= 10 || i === 0 || i === n - 1 || i % Math.ceil(n / 8) === 0;
    const payload = [
      { label: 'รายรับ', value: `฿${formatMoneyTh(b.income)}`, color: palette.success, shape: 'bar' },
      { label: 'รายจ่าย', value: `฿${formatMoneyTh(b.expense)}`, color: palette.error, shape: 'bar' },
      { label: 'สุทธิ', value: `${b.net >= 0 ? '+' : '-'}฿${formatMoneyTh(Math.abs(b.net))}`, color: b.net >= 0 ? palette.successFg : palette.errorFg, shape: 'dot' }
    ];
    const tip = `${b.fullLabel}: รับ ฿${formatMoneyTh(b.income)} · จ่าย ฿${formatMoneyTh(b.expense)}`;

    return `<g>
      <rect x="${startX.toFixed(1)}" y="${(b.income > 0 ? incY : zeroY - 1.5).toFixed(1)}" width="${barW.toFixed(1)}" height="${(b.income > 0 ? Math.max(2, zeroY - incY) : 1.5).toFixed(1)}" rx="2.5" fill="${palette.success}" opacity="${b.income > 0 ? '0.92' : '0.28'}"></rect>
      <rect x="${(startX + barW + 2).toFixed(1)}" y="${(b.expense > 0 ? expY : zeroY - 1.5).toFixed(1)}" width="${barW.toFixed(1)}" height="${(b.expense > 0 ? Math.max(2, zeroY - expY) : 1.5).toFixed(1)}" rx="2.5" fill="${palette.error}" opacity="${b.expense > 0 ? '0.92' : '0.28'}"></rect>
      <rect x="${(padL + i * slotW).toFixed(1)}" y="${padT}" width="${Math.max(10, slotW).toFixed(1)}" height="${plotH}" fill="transparent" tabindex="0" role="button" data-chart-tip="${esc(tip)}" data-chart-sub="${esc(b.fullLabel)}" data-chart-rows="${esc(JSON.stringify(payload))}" aria-label="${esc(tip)}"><title>${esc(tip)}</title></rect>
      ${showX ? `<text x="${(padL + i * slotW + slotW / 2).toFixed(1)}" y="${height - 10}" font-size="10" fill="${palette.axisSubtle}" text-anchor="middle">${esc(b.label)}</text>` : ''}
    </g>`;
  }).join('');

  return `<svg viewBox="0 0 ${width} ${height}" class="w-full h-auto fin-chart-svg" role="group" aria-label="กราฟแนวโน้มรายรับและรายจ่าย">
    <g aria-hidden="true">${gridHtml}</g>
    ${barsHtml}
  </svg>`;
}

function renderNetCashFlowSvg(series, palette) {
  const hasAny = series.some(b => b.income > 0 || b.expense > 0);
  if (!hasAny) {
    return '<p class="text-xs text-slate-500 py-8 text-center">ยังไม่มีข้อมูลสำหรับแสดงแนวโน้มยอดสุทธิในช่วงเวลานี้</p>';
  }

  const width = 600;
  const height = 210;
  const padL = 52;
  const padR = 18;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const nets = series.map(b => b.net);
  const rawMin = Math.min(0, ...nets);
  const rawMax = Math.max(0, ...nets);
  const span = Math.max(1, rawMax - rawMin);
  const minVal = rawMin === 0 ? 0 : rawMin - span * 0.1;
  const maxVal = rawMax === 0 ? span * 0.1 : rawMax + span * 0.1;
  const yAt = v => padT + plotH - ((v - minVal) / (maxVal - minVal || 1)) * plotH;
  const xAt = i => (series.length <= 1 ? padL + plotW / 2 : padL + (i / (series.length - 1)) * plotW);
  const zeroY = yAt(0);

  const gridVals = [maxVal, 0, ...(minVal < 0 ? [minVal] : [])];
  const gridHtml = gridVals.map(val => {
    const y = yAt(val).toFixed(1);
    const isZero = Math.abs(val) < 0.001;
    return `<line x1="${padL}" x2="${width - padR}" y1="${y}" y2="${y}" stroke="${isZero ? palette.axisSubtle : palette.trackEmpty}" stroke-width="${isZero ? '1.2' : '1'}" stroke-dasharray="${isZero ? '' : '3 3'}"/>
      <text x="${padL - 7}" y="${(Number(y) + 3.5).toFixed(1)}" font-size="10" fill="${palette.axis}" text-anchor="end">${esc(formatAxisTick(val))}</text>`;
  }).join('');

  const points = series.map((b, i) => `${xAt(i).toFixed(1)},${yAt(b.net).toFixed(1)}`).join(' ');
  const dotsHtml = series.map((b, i) => {
    const cx = xAt(i).toFixed(1);
    const cy = yAt(b.net).toFixed(1);
    const dotColor = b.net > 0 ? palette.success : b.net < 0 ? palette.error : palette.axisSubtle;
    const showX = series.length <= 10 || i === 0 || i === series.length - 1 || i % Math.ceil(series.length / 8) === 0;
    const payload = [
      { label: 'สุทธิ', value: `${b.net >= 0 ? '+' : '-'}฿${formatMoneyTh(Math.abs(b.net))}`, color: dotColor, shape: 'dot' },
      { label: 'รายรับ', value: `฿${formatMoneyTh(b.income)}`, color: palette.success, shape: 'bar' },
      { label: 'รายจ่าย', value: `฿${formatMoneyTh(b.expense)}`, color: palette.error, shape: 'bar' }
    ];
    const tip = `${b.fullLabel}: สุทธิ ${b.net >= 0 ? '+' : '-'}฿${formatMoneyTh(Math.abs(b.net))}`;
    return `<g>
      <circle cx="${cx}" cy="${cy}" r="${b.count > 0 ? 4 : 2.5}" fill="${dotColor}" stroke="#FFFFFF" stroke-width="1.2"></circle>
      <circle cx="${cx}" cy="${cy}" r="12" fill="transparent" tabindex="0" role="button" data-chart-tip="${esc(tip)}" data-chart-sub="${esc(b.fullLabel)}" data-chart-rows="${esc(JSON.stringify(payload))}" aria-label="${esc(tip)}"><title>${esc(tip)}</title></circle>
      ${showX ? `<text x="${cx}" y="${height - 10}" font-size="10" fill="${palette.axisSubtle}" text-anchor="middle">${esc(b.label)}</text>` : ''}
    </g>`;
  }).join('');

  const lineHtml = series.length >= 2
    ? `<polyline points="${points}" fill="none" stroke="${palette.brandDark}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`
    : `<line x1="${xAt(0).toFixed(1)}" x2="${xAt(0).toFixed(1)}" y1="${zeroY.toFixed(1)}" y2="${yAt(series[0].net).toFixed(1)}" stroke="${palette.brandDark}" stroke-width="3" stroke-linecap="round"/>`;

  return `<svg viewBox="0 0 ${width} ${height}" class="w-full h-auto fin-chart-svg" role="group" aria-label="กราฟแนวโน้มกระแสเงินสดสุทธิ">
    <g aria-hidden="true">
      ${gridHtml}
      ${lineHtml}
    </g>
    ${dotsHtml}
  </svg>`;
}

function renderPeriodCompareExpenseSvg(series, palette) {
  const hasAny = series.some(b => b.expense > 0 || b.prevExpense > 0);
  if (!hasAny) {
    return '<p class="text-xs text-slate-500 py-8 text-center">ยังไม่มีข้อมูลรายจ่ายสำหรับเปรียบเทียบกับช่วงก่อนหน้า</p>';
  }

  const width = 600;
  const height = 210;
  const padL = 52;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxVal = Math.max(...series.flatMap(b => [b.expense, b.prevExpense]), 1);
  const yAt = v => padT + plotH - (Math.max(0, v) / maxVal) * plotH;
  const zeroY = yAt(0);
  const n = Math.max(1, series.length);
  const slotW = plotW / n;
  const pairW = Math.min(44, Math.max(6, slotW * 0.7));
  const barW = Math.max(2, (pairW - 2) / 2);

  const gridHtml = [maxVal, maxVal / 2, 0].map(val => {
    const y = yAt(val).toFixed(1);
    return `<line x1="${padL}" x2="${width - padR}" y1="${y}" y2="${y}" stroke="${palette.trackEmpty}" stroke-width="1" stroke-dasharray="${val === 0 ? '' : '3 3'}"/>
      <text x="${padL - 7}" y="${(Number(y) + 3.5).toFixed(1)}" font-size="10" fill="${palette.axis}" text-anchor="end">${esc(formatAxisTick(val))}</text>`;
  }).join('');

  const barsHtml = series.map((b, i) => {
    const startX = padL + i * slotW + (slotW - pairW) / 2;
    const prevY = yAt(b.prevExpense);
    const curY = yAt(b.expense);
    const showX = n <= 10 || i === 0 || i === n - 1 || i % Math.ceil(n / 8) === 0;
    const diff = b.expense - b.prevExpense;
    const payload = [
      { label: 'ช่วงที่เลือก', value: `฿${formatMoneyTh(b.expense)}`, color: palette.brandDark, shape: 'bar' },
      { label: 'ช่วงก่อนหน้า', value: `฿${formatMoneyTh(b.prevExpense)}`, color: palette.primary400, shape: 'bar' },
      { label: 'ส่วนต่าง', value: renderAbsDelta(diff), color: diff > 0 ? palette.errorFg : diff < 0 ? palette.successFg : palette.axis, shape: 'dot' }
    ];
    const subLabel = b.compareFullLabel ? `${b.fullLabel} vs ${b.compareFullLabel}` : b.fullLabel;
    const tip = `${b.fullLabel}: ฿${formatMoneyTh(b.expense)} (ช่วงก่อน ฿${formatMoneyTh(b.prevExpense)})`;

    return `<g>
      <rect x="${startX.toFixed(1)}" y="${(b.prevExpense > 0 ? prevY : zeroY - 1.5).toFixed(1)}" width="${barW.toFixed(1)}" height="${(b.prevExpense > 0 ? Math.max(2, zeroY - prevY) : 1.5).toFixed(1)}" rx="2.5" fill="${palette.primary400}" opacity="${b.prevExpense > 0 ? '0.9' : '0.32'}"></rect>
      <rect x="${(startX + barW + 2).toFixed(1)}" y="${(b.expense > 0 ? curY : zeroY - 1.5).toFixed(1)}" width="${barW.toFixed(1)}" height="${(b.expense > 0 ? Math.max(2, zeroY - curY) : 1.5).toFixed(1)}" rx="2.5" fill="${palette.brandDark}" opacity="${b.expense > 0 ? '0.95' : '0.28'}"></rect>
      <rect x="${(padL + i * slotW).toFixed(1)}" y="${padT}" width="${Math.max(10, slotW).toFixed(1)}" height="${plotH}" fill="transparent" tabindex="0" role="button" data-chart-tip="${esc(tip)}" data-chart-sub="${esc(subLabel)}" data-chart-rows="${esc(JSON.stringify(payload))}" aria-label="${esc(tip)}"><title>${esc(tip)}</title></rect>
      ${showX ? `<text x="${(padL + i * slotW + slotW / 2).toFixed(1)}" y="${height - 10}" font-size="10" fill="${palette.axisSubtle}" text-anchor="middle">${esc(b.label)}</text>` : ''}
    </g>`;
  }).join('');

  return `<svg viewBox="0 0 ${width} ${height}" class="w-full h-auto fin-chart-svg" role="group" aria-label="กราฟเปรียบเทียบรายจ่ายกับช่วงก่อนหน้า">
    <g aria-hidden="true">${gridHtml}</g>
    ${barsHtml}
  </svg>`;
}

function renderCategoryRow(item, idx, period, type) {
  const isIncome = type === 'income';
  const invertTone = !isIncome;
  let changeHtml = '';
  if (item.trend === 'new') {
    changeHtml = `<span class="rep-delta is-neutral">หมวดใหม่ (+฿${formatMoneyTh(item.currentAmount)})</span>`;
  } else if (item.deltaPct !== null) {
    const absTxt = renderAbsDelta(item.delta);
    const arrow = item.delta > 0 ? '↑' : item.delta < 0 ? '↓' : '';
    const isGood = invertTone ? item.delta < 0 : item.delta > 0;
    const toneCls = Math.abs(item.deltaPct) < 0.5 ? 'is-neutral' : isGood ? 'is-good' : 'is-warn';
    changeHtml = `<span class="rep-delta ${toneCls}">${arrow} ${absTxt} (${item.delta > 0 ? '+' : ''}${item.deltaPct}%)</span>`;
  } else {
    changeHtml = '<span class="rep-delta is-neutral">ไม่มีข้อมูลช่วงก่อน</span>';
  }

  const ariaLabel = `ดูรายการ${isIncome ? 'รายรับ' : 'รายจ่าย'}หมวด ${item.category} ${formatMoneyTh(item.currentAmount)} บาท (${item.sharePct}%)`;

  return `
    <button type="button"
      class="rep-cat-row tabular-nums"
      data-rep-drill-cat="${esc(item.category)}"
      data-rep-drill-type="${esc(type)}"
      data-rep-drill-raw="${esc(item.rawCategories.join('||'))}"
      data-rep-drill-start="${esc(period.start)}"
      data-rep-drill-end="${esc(period.end)}"
      data-rep-drill-label="${esc(period.rangeLabel)}"
      aria-label="${esc(ariaLabel)}">
      <div class="rep-cat-top">
        <span class="rep-cat-name">
          <span class="rep-rank">#${idx + 1}</span>
          <span aria-hidden="true">${item.icon}</span>
          <span class="truncate font-semibold text-slate-800">${esc(item.category)}</span>
          <span class="fin-cat-count">${item.currentCount} รายการ</span>
        </span>
        <span class="rep-cat-amount">
          <b>฿${formatMoneyTh(item.currentAmount)}</b>
          <span class="fin-cat-pct">${item.sharePct}%</span>
        </span>
      </div>
      <div class="rep-cat-bar${isIncome ? ' is-income' : ''}" aria-hidden="true">
        <span style="width:${Math.min(100, item.sharePct)}%"></span>
      </div>
      <div class="rep-cat-foot">
        <span class="text-[11px] text-slate-500">ช่วงก่อน: ${item.previousAmount > 0 ? `฿${formatMoneyTh(item.previousAmount)}` : 'ไม่มีรายการ'}</span>
        ${changeHtml}
      </div>
    </button>`;
}

export function buildFinanceReportsHtml({
  records = [],
  periodKey = 'this_month',
  chartMode = 'compare',
  categoryMode = 'expense',
  today,
  selectedMonth = '',
  customStart = '',
  customEnd = '',
  isLoading = false,
  syncError = null,
  budgetReport = null,
  intelligence = null
} = {}) {
  const toolbarHtml = `
    <div class="fin-toolbar" role="region" aria-label="เลือกช่วงเวลารายงานการเงิน">
      <div class="tm-seg tm-seg--scroll fin-period-seg" role="tablist" aria-label="ช่วงเวลารายงาน">
        ${REPORT_PERIODS.map(p => {
          const active = periodKey === p.key;
          return `<button type="button" role="tab" data-rep-period="${esc(p.key)}" aria-selected="${active}" class="tm-seg-btn${active ? ' is-active' : ''}">${esc(p.label)}</button>`;
        }).join('')}
      </div>
      <div id="rep-custom-range" class="fin-custom-range${periodKey === 'custom' ? '' : ' hidden'}">
        <label class="fin-date-field">
          <span class="text-[11px] font-medium text-slate-600">เริ่ม</span>
          <input id="rep-custom-start" type="date" class="input text-xs !py-1.5" value="${esc(customStart)}" aria-label="วันที่เริ่มต้นรายงาน">
        </label>
        <label class="fin-date-field">
          <span class="text-[11px] font-medium text-slate-600">สิ้นสุด</span>
          <input id="rep-custom-end" type="date" class="input text-xs !py-1.5" value="${esc(customEnd)}" aria-label="วันที่สิ้นสุดรายงาน">
        </label>
      </div>
    </div>`;

  if (isLoading) {
    return `${toolbarHtml}
      <div class="card" role="status" aria-live="polite">
        ${loadingState({ label: 'กำลังคำนวณรายงานและการวิเคราะห์การเงิน…' })}
      </div>`;
  }

  if (syncError && (!Array.isArray(records) || records.length === 0)) {
    return `${toolbarHtml}
      <div class="card" role="alert">
        ${errorState({ message: `โหลดข้อมูลรายงานไม่สำเร็จ (${syncError}) กรุณาตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง` })}
      </div>`;
  }

  const data = buildFinancialReportData(records, {
    periodKey,
    today,
    selectedMonth,
    customStart,
    customEnd
  });

  if (!data.valid) {
    return `${toolbarHtml}
      <div class="card" role="alert">
        ${errorState({ message: data.error || 'ช่วงเวลาที่เลือกไม่ถูกต้อง' })}
      </div>`;
  }

  const {
    period,
    summary,
    previousSummary,
    comparison,
    trendSeries,
    expenseCategories,
    incomeCategories,
    insights,
    monthVsLastMonth,
    hasAnyData,
    hasPreviousData,
    totalRowsInPeriod,
    isInsufficientForTrend
  } = data;

  const palette = getChartPalette();
  const syncBanner = syncError
    ? `<div class="fin-sync-warn" role="status">${iconSvg('alert', { size: 15 })}<span>เชื่อมต่อเซิร์ฟเวอร์ขัดข้อง (${esc(syncError)}) — กำลังแสดงรายงานจากข้อมูลที่มีอยู่ในเครื่อง</span></div>`
    : '';

  const headerHtml = `
    <div class="fin-header-row">
      <div class="min-w-0">
        <p class="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">รายงานและการวิเคราะห์การเงิน</p>
        <h3 class="text-base sm:text-lg font-bold text-slate-800 truncate">${esc(period.rangeLabel)}</h3>
        <p class="text-xs text-slate-500 mt-0.5">เปรียบเทียบกับ ${esc(period.compareLabel)} · รวม ${period.days} วัน</p>
      </div>
      <div class="flex flex-wrap items-center gap-2 shrink-0">
        <button type="button" data-rep-view-all data-rep-drill-start="${esc(period.start)}" data-rep-drill-end="${esc(period.end)}" data-rep-drill-label="${esc(period.rangeLabel)}" class="btn btn-soft btn-sm min-h-[40px] text-xs">
          ${iconSvg('report', { size: 14 })}<span>ดูรายการ (${totalRowsInPeriod})</span>
        </button>
      </div>
    </div>`;

  if (!hasAnyData) {
    const prevHint = hasPreviousData
      ? `<p class="text-xs text-slate-500 text-center">ช่วงก่อนหน้า (${esc(period.compareLabel)}) มีรายรับ ฿${formatMoneyTh(previousSummary.income)} · รายจ่าย ฿${formatMoneyTh(previousSummary.expense)} (${previousSummary.totalRows} รายการ)</p>`
      : '';
    return `${toolbarHtml}
      ${syncBanner}
      <section class="card space-y-4">
        ${headerHtml}
        ${emptyState({
          icon: 'pie',
          title: `ยังไม่มีข้อมูลใน${period.label}`,
          description: 'เมื่อมีรายการรายรับหรือรายจ่ายในช่วงเวลานี้ ระบบจะแสดงสรุปเปรียบเทียบ กราฟแนวโน้ม สัดส่วนหมวดหมู่ และข้อสังเกตทางการเงินให้อัตโนมัติ'
        })}
        ${prevHint}
        <div class="flex flex-wrap justify-center gap-2">
          <button type="button" data-fin-add="expense" class="btn btn-primary btn-sm min-h-[44px]">${iconSvg('plus', { size: 15 })} เพิ่มรายจ่าย</button>
          <button type="button" data-fin-add="income" class="btn btn-soft btn-sm min-h-[44px]">${iconSvg('plus', { size: 15 })} เพิ่มรายรับ</button>
        </div>
      </section>`;
  }

  // A. Financial Summary KPIs (transfer strictly separated)
  const kpiHtml = `
    <div id="rep-summary-grid" class="fin-kpi-grid tabular-nums">
      <div class="fin-kpi-card is-income">
        <p class="fin-kpi-label">รายรับรวม</p>
        <p class="fin-kpi-value text-emerald-800">+${formatMoneyTh(summary.income)} <small>฿</small></p>
        <div class="fin-kpi-foot">
          <span class="fin-kpi-count">${summary.incomeCount} รายการ</span>
          ${renderDeltaText(comparison.income.delta, comparison.income.deltaPct, { invertTone: false })}
        </div>
      </div>
      <div class="fin-kpi-card is-expense">
        <p class="fin-kpi-label">รายจ่ายรวม</p>
        <p class="fin-kpi-value text-rose-800">-${formatMoneyTh(summary.expense)} <small>฿</small></p>
        <div class="fin-kpi-foot">
          <span class="fin-kpi-count">${summary.expenseCount} รายการ</span>
          ${renderDeltaText(comparison.expense.delta, comparison.expense.deltaPct, { invertTone: true })}
        </div>
      </div>
      <div class="fin-kpi-card is-net">
        <p class="fin-kpi-label">กระแสเงินสดสุทธิ</p>
        <p class="fin-kpi-value ${summary.net >= 0 ? 'text-brand-dark' : 'text-rose-700'}">${summary.net >= 0 ? '+' : '-'}${formatMoneyTh(Math.abs(summary.net))} <small>฿</small></p>
        <div class="fin-kpi-foot">
          <span class="fin-kpi-count">เฉลี่ยจ่าย ฿${formatMoneyTh(summary.avgDailyExpense)}/วัน</span>
          ${comparison.net.deltaPct !== null ? renderDeltaText(comparison.net.delta, comparison.net.deltaPct, { invertTone: false }) : ''}
        </div>
      </div>
      <div class="fin-kpi-card rep-transfer-card">
        <p class="fin-kpi-label">โอนระหว่างบัญชี (แยก)</p>
        <p class="fin-kpi-value text-brand-dark">↔ ${formatMoneyTh(summary.transferTotal)} <small>฿</small></p>
        <div class="fin-kpi-foot">
          <span class="fin-kpi-count">${summary.transferCount} รายการ · ไม่นับรวมรับ–จ่าย</span>
        </div>
      </div>
    </div>`;

  // B. Income and Expense Trends
  const safeChartMode = ['compare', 'net', 'prev_expense'].includes(chartMode) ? chartMode : 'compare';
  const chartSvg = safeChartMode === 'net'
    ? renderNetCashFlowSvg(trendSeries, palette)
    : safeChartMode === 'prev_expense'
      ? renderPeriodCompareExpenseSvg(trendSeries, palette)
      : renderIncomeExpenseTrendSvg(trendSeries, palette);

  const legendHtml = safeChartMode === 'net'
    ? `<div class="ov-legend-row"><span class="ov-legend-item"><span class="fin-dot" style="background:${palette.success}"></span>สุทธิเป็นบวก</span><span class="ov-legend-item"><span class="fin-dot" style="background:${palette.error}"></span>สุทธิติดลบ</span></div>`
    : safeChartMode === 'prev_expense'
      ? `<div class="ov-legend-row"><span class="ov-legend-item"><span class="fin-dot" style="background:${palette.brandDark}"></span>รายจ่ายช่วงที่เลือก</span><span class="ov-legend-item"><span class="fin-dot" style="background:${palette.primary400}"></span>รายจ่ายช่วงก่อนหน้า</span></div>`
      : `<div class="ov-legend-row"><span class="ov-legend-item"><span class="fin-dot" style="background:${palette.success}"></span>รายรับ</span><span class="ov-legend-item"><span class="fin-dot" style="background:${palette.error}"></span>รายจ่าย</span></div>`;

  const chartTitle = safeChartMode === 'net'
    ? 'แนวโน้มกระแสเงินสดสุทธิ'
    : safeChartMode === 'prev_expense'
      ? 'เปรียบเทียบรายจ่ายกับช่วงก่อนหน้า'
      : 'แนวโน้มรายรับและรายจ่าย';

  // C. Period Comparison Table
  const compareRows = [
    {
      label: 'รายรับรวม',
      cur: `฿${formatMoneyTh(summary.income)}`,
      prev: `฿${formatMoneyTh(previousSummary.income)}`,
      metric: comparison.income,
      invertTone: false
    },
    {
      label: 'รายจ่ายรวม',
      cur: `฿${formatMoneyTh(summary.expense)}`,
      prev: `฿${formatMoneyTh(previousSummary.expense)}`,
      metric: comparison.expense,
      invertTone: true
    },
    {
      label: 'ยอดสุทธิ (รับ − จ่าย)',
      cur: `${summary.net >= 0 ? '+' : '-'}฿${formatMoneyTh(Math.abs(summary.net))}`,
      prev: `${previousSummary.net >= 0 ? '+' : '-'}฿${formatMoneyTh(Math.abs(previousSummary.net))}`,
      metric: comparison.net,
      invertTone: false
    },
    {
      label: 'เฉลี่ยรายจ่าย / วัน',
      cur: `฿${formatMoneyTh(summary.avgDailyExpense)}`,
      prev: `฿${formatMoneyTh(previousSummary.avgDailyExpense)}`,
      metric: comparison.avgDailyExpense,
      invertTone: true
    },
    {
      label: 'โอนระหว่างบัญชี (แยก)',
      cur: `฿${formatMoneyTh(summary.transferTotal)}`,
      prev: `฿${formatMoneyTh(previousSummary.transferTotal)}`,
      metric: comparison.transferTotal,
      invertTone: false,
      neutralOnly: true
    }
  ];

  const monthHighlightHtml = monthVsLastMonth
    ? `<div class="rep-month-strip tabular-nums">
        <span class="text-xs font-semibold text-slate-700">สรุปเทียบ${esc(monthVsLastMonth.label)} กับ ${esc(monthVsLastMonth.compareLabel)}:</span>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span>รายจ่าย <b>฿${formatMoneyTh(monthVsLastMonth.expense.current)}</b> ${renderDeltaText(monthVsLastMonth.expense.delta, monthVsLastMonth.expense.deltaPct, { invertTone: true, showZeroHint: false })}</span>
          <span>รายรับ <b>฿${formatMoneyTh(monthVsLastMonth.income.current)}</b> ${renderDeltaText(monthVsLastMonth.income.delta, monthVsLastMonth.income.deltaPct, { invertTone: false, showZeroHint: false })}</span>
        </div>
      </div>`
    : '';

  // D. Category Analysis
  const safeCatMode = categoryMode === 'income' ? 'income' : 'expense';
  const activeCats = safeCatMode === 'income' ? incomeCategories : expenseCategories;
  const visibleCats = activeCats.items.slice(0, 8);
  const moreCats = activeCats.items.slice(8);

  const catListHtml = activeCats.items.length
    ? `${visibleCats.map((item, idx) => renderCategoryRow(item, idx, period, safeCatMode)).join('')}
       ${moreCats.length ? `<details class="tm-details rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 mt-2">
         <summary class="tm-details-summary cursor-pointer text-xs font-semibold text-slate-700 select-none"><span>หมวดอื่น ๆ (${moreCats.length} หมวด)</span>${detailsToggleHtml({ compact: true })}</summary>
         <div class="mt-2 space-y-2">${moreCats.map((item, idx) => renderCategoryRow(item, idx + 8, period, safeCatMode)).join('')}</div>
       </details>` : ''}`
    : `<p class="text-xs text-slate-500 py-5 text-center">ยังไม่มีรายการ${safeCatMode === 'income' ? 'รายรับ' : 'รายจ่าย'}ใน${esc(period.label)}</p>`;

  // E. Factual Insights
  const insightIcon = tone => {
    if (tone === 'positive') return 'check-circle';
    if (tone === 'warning') return 'alert';
    return 'info';
  };

  const insightsHtml = insights.length
    ? `<div class="fin-insights-list">
        ${insights.map(ins => `
          <article class="fin-insight is-${esc(ins.tone)}">
            <span class="fin-insight-ico" aria-hidden="true">${iconSvg(insightIcon(ins.tone), { size: 16 })}</span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-baseline justify-between gap-1.5">
                <h4 class="text-xs sm:text-sm font-bold text-slate-800">${esc(ins.title)}</h4>
                ${ins.metric ? `<span class="text-xs font-bold tabular-nums fin-insight-metric">${esc(ins.metric)}</span>` : ''}
              </div>
              <p class="text-xs text-slate-600 mt-0.5 leading-relaxed">${esc(ins.detail)}</p>
            </div>
          </article>`).join('')}
      </div>`
    : `<p class="text-xs text-slate-500 py-3">ยังไม่มีข้อมูลเพียงพอสำหรับสร้างข้อสังเกตเพิ่มเติมใน${esc(period.label)}</p>`;

  return `
    ${toolbarHtml}
    ${syncBanner}

    <section class="card space-y-4">
      ${headerHtml}
      ${kpiHtml}
      ${monthHighlightHtml}
    </section>

    <section class="card space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2 min-w-0">
          <h4 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('pie', { size: 16, className: 'text-brand' })}<span>${chartTitle}</span></h4>
          <span class="tm-badge tm-badge-info">รายช่วง: ${esc(period.granularityLabel)}</span>
        </div>
        <div class="tm-seg tm-seg--3 rep-chart-seg" role="tablist" aria-label="รูปแบบกราฟรายงาน">
          <button type="button" role="tab" data-rep-chart="compare" aria-selected="${safeChartMode === 'compare'}" class="tm-seg-btn${safeChartMode === 'compare' ? ' is-active' : ''}">รับ–จ่าย</button>
          <button type="button" role="tab" data-rep-chart="net" aria-selected="${safeChartMode === 'net'}" class="tm-seg-btn${safeChartMode === 'net' ? ' is-active' : ''}">สุทธิ</button>
          <button type="button" role="tab" data-rep-chart="prev_expense" aria-selected="${safeChartMode === 'prev_expense'}" class="tm-seg-btn${safeChartMode === 'prev_expense' ? ' is-active' : ''}">เทียบก่อนหน้า</button>
        </div>
      </div>
      ${isInsufficientForTrend ? '<p class="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">ข้อมูลยังมีน้อยกว่า 2 ช่วงเวลา กราฟจึงแสดงเฉพาะจุดที่มีข้อมูลจริง เมื่อบันทึกต่อเนื่องจะเห็นแนวโน้มชัดเจนขึ้น</p>' : ''}
      <div class="fin-chart-box">
        ${legendHtml}
        <div id="rep-chart-stage" class="fin-chart-stage">${chartSvg}</div>
      </div>
    </section>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
      <section class="card space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('sliders', { size: 16, className: 'text-brand' })}<span>วิเคราะห์ตามหมวดหมู่</span></h4>
            <p class="text-[11px] text-slate-500">แตะหมวดหมู่เพื่อดูรายการที่เกี่ยวข้อง (ไม่นับรายการโอน)</p>
          </div>
          <div class="tm-seg tm-seg--2 fin-chart-seg" role="tablist" aria-label="เลือกหมวดรายจ่ายหรือรายรับ">
            <button type="button" role="tab" data-rep-cat-mode="expense" aria-selected="${safeCatMode === 'expense'}" class="tm-seg-btn${safeCatMode === 'expense' ? ' is-active' : ''}">รายจ่าย</button>
            <button type="button" role="tab" data-rep-cat-mode="income" aria-selected="${safeCatMode === 'income'}" class="tm-seg-btn${safeCatMode === 'income' ? ' is-active' : ''}">รายรับ</button>
          </div>
        </div>
        <div class="flex items-center justify-between text-xs text-slate-600 tabular-nums border-b border-slate-100 pb-2">
          <span>รวม${safeCatMode === 'income' ? 'รายรับ' : 'รายจ่าย'}ในช่วงนี้: <b class="text-slate-800">฿${formatMoneyTh(activeCats.total)}</b></span>
          <span>ช่วงก่อน: ฿${formatMoneyTh(activeCats.previousTotal)}</span>
        </div>
        <div id="rep-category-list" class="space-y-2">${catListHtml}</div>
      </section>

      <section class="card space-y-3">
        <div>
          <h4 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('swap', { size: 16, className: 'text-brand' })}<span>ตารางเปรียบเทียบช่วงเวลา</span></h4>
          <p class="text-[11px] text-slate-500">${esc(period.rangeLabel)} เทียบกับ ${esc(period.compareLabel)}</p>
        </div>
        <div class="rep-table-wrap">
          <table class="rep-compare-table tabular-nums">
            <thead>
              <tr>
                <th>รายการ</th>
                <th class="text-right">ช่วงที่เลือก</th>
                <th class="text-right">ช่วงก่อน</th>
                <th class="text-right">เปลี่ยนแปลง</th>
              </tr>
            </thead>
            <tbody>
              ${compareRows.map(row => `
                <tr>
                  <td class="font-medium text-slate-700">${esc(row.label)}</td>
                  <td class="text-right font-bold text-slate-800">${esc(row.cur)}</td>
                  <td class="text-right text-slate-600">${esc(row.prev)}</td>
                  <td class="text-right">
                    <div class="rep-change-cell">
                      <span class="text-xs font-semibold text-slate-700">${renderAbsDelta(row.metric.delta)}</span>
                      ${row.neutralOnly
                        ? '<span class="rep-delta is-neutral">แยกจากรับ–จ่าย</span>'
                        : renderDeltaText(row.metric.delta, row.metric.deltaPct, { invertTone: row.invertTone })}
                    </div>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
        ${!hasPreviousData ? '<p class="text-[11px] text-slate-500">หมายเหตุ: ไม่มีข้อมูลในช่วงก่อนหน้า จึงไม่คำนวณเปอร์เซ็นต์การเปลี่ยนแปลง</p>' : ''}
      </section>
    </div>

    <section class="card space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h4 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('report', { size: 16, className: 'text-brand' })}<span>ข้อเท็จจริงจากตัวเลขในช่วงนี้</span></h4>
        <span class="text-[11px] text-slate-500">สรุปเฉพาะตัวเลขจริงในช่วงเวลาที่เลือก</span>
      </div>
      ${insightsHtml}
      ${summary.transferCount > 0 ? `<p class="text-[11px] text-slate-500">หมายเหตุ: รายการโอนระหว่างบัญชี ${summary.transferCount} รายการ (รวม ฿${formatMoneyTh(summary.transferTotal)}) ถูกแยกไว้และไม่ถูกนำไปคำนวณในยอดรายรับ รายจ่าย สัดส่วนหมวดหมู่ และกราฟแนวโน้ม</p>` : ''}
    </section>

    ${budgetReport?.tracker && (budgetReport.tracker.hasAnyBudget || (budgetReport.monthlyHistory || []).some(h => h.budget > 0)) ? `
      <section class="card space-y-3" data-rep-budget-section>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('sliders', { size: 16, className: 'text-brand' })}<span>เปรียบเทียบงบประมาณ vs รายจ่ายจริง (${esc(budgetReport.tracker.monthLabel)})</span></h4>
            <p class="text-[11px] text-slate-500">แยกคำนวณเฉพาะรายจ่ายจริง ไม่นับรายรับและการโอนระหว่างบัญชี</p>
          </div>
          <button type="button" data-open-budget-tab="budget" data-open-budget-month="${esc(budgetReport.tracker.month)}" class="ov-card-link">แก้ไขงบประมาณ →</button>
        </div>
        ${budgetReport.tracker.hasAnyBudget ? `
          <div class="bp-kpi-grid bp-kpi-grid--3 tabular-nums">
            <div class="bp-kpi-card">
              <span class="bp-kpi-label">งบประมาณเดือนนี้</span>
              <b class="bp-kpi-val text-slate-800">฿${formatMoneyTh(budgetReport.tracker.effectiveTotalBudget)}</b>
            </div>
            <div class="bp-kpi-card ${budgetReport.tracker.overallStatus === 'over' ? 'is-over' : ''}">
              <span class="bp-kpi-label">รายจ่ายจริง</span>
              <b class="bp-kpi-val text-rose-800">฿${formatMoneyTh(budgetReport.tracker.effectiveTotalSpent)}</b>
            </div>
            <div class="bp-kpi-card ${budgetReport.tracker.totalVariance < 0 ? 'is-over' : 'is-within'}">
              <span class="bp-kpi-label">ส่วนต่างงบประมาณ</span>
              <b class="bp-kpi-val ${budgetReport.tracker.totalVariance < 0 ? 'text-rose-700' : 'text-emerald-800'}">${budgetReport.tracker.totalVariance >= 0 ? '+' : '-'}฿${formatMoneyTh(Math.abs(budgetReport.tracker.totalVariance))}</b>
            </div>
          </div>
          ${budgetReport.tracker.items.length ? `
            <div class="rep-table-wrap">
              <table class="rep-compare-table tabular-nums">
                <thead>
                  <tr>
                    <th>หมวดหมู่</th>
                    <th class="text-right">งบประมาณ</th>
                    <th class="text-right">ใช้จริง</th>
                    <th class="text-right">ส่วนต่าง</th>
                    <th class="text-right">สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  ${budgetReport.tracker.items.map(item => `
                    <tr>
                      <td class="font-medium text-slate-700"><span aria-hidden="true">${item.icon}</span> ${esc(item.category)}</td>
                      <td class="text-right text-slate-600">฿${formatMoneyTh(item.budget)}</td>
                      <td class="text-right font-bold text-slate-800">฿${formatMoneyTh(item.spent)} (${item.usedPct}%)</td>
                      <td class="text-right font-semibold ${item.variance < 0 ? 'text-rose-700' : 'text-emerald-700'}">${item.variance >= 0 ? '+' : '-'}฿${formatMoneyTh(Math.abs(item.variance))}</td>
                      <td class="text-right"><span class="bp-status-badge ${item.status === 'over' ? 'is-over' : item.status === 'near' ? 'is-near' : 'is-within'}">${esc(item.statusLabel)}</span></td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>` : ''}` : ''}
        ${(budgetReport.monthlyHistory || []).filter(h => h.budget > 0).length >= 1 ? `
          <div class="pt-2 border-t border-slate-100 space-y-2 tabular-nums">
            <p class="text-xs font-semibold text-slate-700">ประวัติงบประมาณเทียบรายจ่ายจริงรายเดือน</p>
            <div class="space-y-1.5">
              ${budgetReport.monthlyHistory.filter(h => h.budget > 0).map(h => {
                const maxBar = Math.max(h.budget, h.actual, 1);
                const budW = Math.min(100, (h.budget / maxBar) * 100);
                const actW = Math.min(100, (h.actual / maxBar) * 100);
                return `<div class="space-y-0.5 text-[11px]">
                  <div class="flex items-center justify-between gap-2">
                    <b class="text-slate-700">${esc(h.label)}</b>
                    <span class="text-slate-600">จริง ฿${formatMoneyTh(h.actual)} / งบ ฿${formatMoneyTh(h.budget)} ${h.usedPct !== null ? `(${h.usedPct}%)` : ''}</span>
                  </div>
                  <div class="rep-budget-dual-bar" aria-hidden="true">
                    <span class="is-budget" style="width:${budW}%"></span>
                    <span class="is-actual ${h.status === 'over' ? 'is-over' : ''}" style="width:${actW}%"></span>
                  </div>
                </div>`;
              }).join('')}
            </div>
          </div>` : ''}
      </section>` : ''}

    ${intelligence ? renderFinancialInsightsCardHtml({
      intelligence,
      title: 'วิเคราะห์เชิงลึกและคำแนะนำ',
      subtitle: `เชื่อมโยงกับข้อมูลรายงาน${intelligence.monthLabel ? ` · ${intelligence.monthLabel}` : ''}`,
      maxInsights: 4,
      maxRecommendations: 3,
      dataTestAttr: 'data-rep-intelligence-card',
      askPrompts: [
        'เดือนนี้ใช้เงินมากกว่าเดือนที่แล้วหรือไม่?',
        'หมวดไหนมีค่าใช้จ่ายสูงที่สุด?',
        'ค่าใช้จ่ายอะไรเพิ่มขึ้นผิดปกติ?'
      ]
    }) : ''}
  `;
}

export function hydrateFinanceReports(container) {
  if (!container) return;
  const chartStage = container.querySelector('#rep-chart-stage');
  if (chartStage) {
    bindChartInspector(chartStage, {
      hint: 'แตะหรือชี้บนกราฟเพื่อดูรายละเอียดตัวเลขแต่ละช่วงเวลา'
    });
  }
}
