import { resolvedSleepHours } from './bodyStats.js';
import { getChartPalette } from './chartPrimitives.js';
import { addDays, esc, fmtDate, isDateStr, localDateStr, parseLocal, round1 } from './util.js';

export const HEALTH_SNAPSHOT_RANGES = [7, 14, 30];
export const HEALTH_SNAPSHOT_CHART_MODES = ['combo', 'line', 'bar'];

export function shortThaiDate(dateStr) {
  if (!isDateStr(dateStr)) return '-';
  return parseLocal(dateStr).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

const round2 = n => Math.round(n * 100) / 100;

function formatCompactSteps(v) {
  const n = Math.round(Number(v) || 0);
  if (n >= 1000) {
    const k = n / 1000;
    return Number.isInteger(k) ? `${k}k` : `${round1(k)}k`;
  }
  return n.toLocaleString();
}

function computeTightDomain(values, { floorZero = false, minSpan = 1, defaultPad = 0.5 } = {}) {
  if (!values.length) return { min: 0, max: minSpan };
  let min = Math.min(...values);
  let max = Math.max(...values);
  const span = max - min;
  if (span < minSpan) {
    min -= defaultPad;
    max += defaultPad;
  } else {
    const pad = span * 0.18;
    min -= pad;
    max += pad;
  }
  if (floorZero) min = Math.max(0, min);
  return {
    min: round1(min),
    max: round1(Math.max(min + 0.5, max))
  };
}

function computeSleepDomain(values) {
  if (!values.length) return { min: 0, max: 10 };
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const min = Math.max(0, Math.floor((rawMin - 0.6) * 2) / 2);
  const max = Math.max(min + 2, Math.ceil((rawMax + 0.6) * 2) / 2);
  return { min: round1(min), max: round1(max) };
}

function computeStepsDomain(values) {
  if (!values.length) return { min: 0, max: 10000 };
  const maxSteps = Math.max(...values);
  const niceMax = Math.max(2000, Math.ceil((maxSteps * 1.12) / 1000) * 1000);
  return { min: 0, max: niceMax };
}

export function buildHealthSnapshotModel(bodyRecords = [], { days = 14, today = localDateStr() } = {}) {
  const safeDays = HEALTH_SNAPSHOT_RANGES.includes(Number(days)) ? Number(days) : 14;
  const safeToday = isDateStr(today) ? today : localDateStr();

  const sortedValid = (Array.isArray(bodyRecords) ? bodyRecords : [])
    .filter(r => isDateStr(r?.date) && r.date <= safeToday)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const byDate = new Map();
  for (const r of sortedValid) {
    const weight = typeof r.weight === 'number' && Number.isFinite(r.weight) && r.weight > 0 ? round2(r.weight) : null;
    const sleepRaw = resolvedSleepHours(r);
    const sleepHours = typeof sleepRaw === 'number' && Number.isFinite(sleepRaw) && sleepRaw >= 0 ? round2(sleepRaw) : null;
    const steps = typeof r.steps === 'number' && Number.isFinite(r.steps) && r.steps >= 0 ? Math.round(r.steps) : null;
    if (weight === null && sleepHours === null && steps === null) continue;

    const prev = byDate.get(r.date) || { date: r.date, weight: null, sleepHours: null, steps: null };
    if (weight !== null) prev.weight = weight;
    if (sleepHours !== null) prev.sleepHours = sleepHours;
    if (steps !== null) prev.steps = steps;
    byDate.set(r.date, prev);
  }

  const allDates = [...byDate.keys()].sort();
  const latestRecordDate = allDates.length ? allDates[allDates.length - 1] : null;
  const defaultStart = addDays(safeToday, -(safeDays - 1));
  const hasRecentRecord = allDates.some(d => d >= defaultStart && d <= safeToday);
  const isHistoricalWindow = Boolean(latestRecordDate && !hasRecentRecord);
  const endDate = isHistoricalWindow ? latestRecordDate : safeToday;
  const startDate = addDays(endDate, -(safeDays - 1));

  const prevEndDate = addDays(startDate, -1);
  const prevStartDate = addDays(prevEndDate, -(safeDays - 1));
  const prevWeightWindow = [];
  const prevSleepWindow = [];
  const prevStepsWindow = [];
  for (let i = 0; i < safeDays; i += 1) {
    const rec = byDate.get(addDays(prevStartDate, i));
    if (!rec) continue;
    if (rec.weight !== null) prevWeightWindow.push(rec.weight);
    if (rec.sleepHours !== null) prevSleepWindow.push(rec.sleepHours);
    if (rec.steps !== null) prevStepsWindow.push(rec.steps);
  }

  const points = [];
  for (let i = 0; i < safeDays; i += 1) {
    const date = addDays(startDate, i);
    const rec = byDate.get(date);
    const weight = rec?.weight ?? null;
    const sleepHours = rec?.sleepHours ?? null;
    const steps = rec?.steps ?? null;
    points.push({
      date,
      shortDate: shortThaiDate(date),
      fullDate: fmtDate(date),
      weight,
      sleepHours,
      steps,
      hasAny: weight !== null || sleepHours !== null || steps !== null
    });
  }

  const weightWindow = points.map(p => p.weight).filter(v => v !== null);
  const sleepWindow = points.map(p => p.sleepHours).filter(v => v !== null);
  const stepsWindow = points.map(p => p.steps).filter(v => v !== null);

  const findLatestOverall = key => {
    for (let i = allDates.length - 1; i >= 0; i -= 1) {
      const rec = byDate.get(allDates[i]);
      if (rec && rec[key] !== null) return { value: rec[key], date: rec.date };
    }
    return null;
  };

  const latestWeightRaw = findLatestOverall('weight');
  const latestSleepRaw = findLatestOverall('sleepHours');
  const latestStepsRaw = findLatestOverall('steps');

  const buildComparison = (key, latestRaw, prevValues, isInteger = false) => {
    if (!prevValues.length) return null;
    const todayVal = byDate.get(safeToday)?.[key] ?? null;
    let currentValue = null;
    let currentDate = null;
    let isToday = false;
    if (todayVal !== null) {
      currentValue = todayVal;
      currentDate = safeToday;
      isToday = true;
    } else if (latestRaw && latestRaw.date >= startDate && latestRaw.date <= endDate) {
      currentValue = latestRaw.value;
      currentDate = latestRaw.date;
    }
    if (currentValue === null) return null;

    const meanRaw = prevValues.reduce((sum, v) => sum + v, 0) / prevValues.length;
    const prevAvg = isInteger ? Math.round(meanRaw) : round1(meanRaw);
    const diff = isInteger ? Math.round(currentValue - meanRaw) : round1(currentValue - meanRaw);
    const direction = diff > 0 ? 'up' : (diff < 0 ? 'down' : 'flat');

    return {
      currentValue,
      currentDate,
      isToday,
      prevAvg,
      prevCount: prevValues.length,
      diff,
      direction
    };
  };

  const weightDelta = weightWindow.length >= 2
    ? round1(weightWindow[weightWindow.length - 1] - weightWindow[0])
    : null;
  const sleepAvg = sleepWindow.length
    ? round1(sleepWindow.reduce((sum, v) => sum + v, 0) / sleepWindow.length)
    : null;
  const stepsAvg = stepsWindow.length
    ? Math.round(stepsWindow.reduce((sum, v) => sum + v, 0) / stepsWindow.length)
    : null;

  return {
    days: safeDays,
    today: safeToday,
    startDate,
    endDate,
    prevPeriod: { startDate: prevStartDate, endDate: prevEndDate },
    isHistoricalWindow,
    hasAnyOverall: allDates.length > 0,
    points,
    counts: {
      totalDaysWithData: points.filter(p => p.hasAny).length,
      weightCount: weightWindow.length,
      sleepCount: sleepWindow.length,
      stepsCount: stepsWindow.length
    },
    latest: {
      weight: latestWeightRaw
        ? {
            ...latestWeightRaw,
            delta: weightDelta,
            comparison: buildComparison('weight', latestWeightRaw, prevWeightWindow, false)
          }
        : null,
      sleepHours: latestSleepRaw
        ? {
            ...latestSleepRaw,
            avg: sleepAvg,
            comparison: buildComparison('sleepHours', latestSleepRaw, prevSleepWindow, false)
          }
        : null,
      steps: latestStepsRaw
        ? {
            ...latestStepsRaw,
            avg: stepsAvg,
            comparison: buildComparison('steps', latestStepsRaw, prevStepsWindow, true)
          }
        : null
    },
    domains: {
      weight: computeTightDomain(weightWindow, { floorZero: true, minSpan: 1, defaultPad: 0.6 }),
      sleepHours: computeSleepDomain(sleepWindow),
      steps: computeStepsDomain(stepsWindow)
    }
  };
}

export function renderHealthSnapshotChartSvg(model, {
  visibleSeries = { weight: true, sleepHours: true, steps: true },
  chartMode = 'combo',
  palette = getChartPalette(),
  width = 480,
  height = 212
} = {}) {
  const points = Array.isArray(model?.points) ? model.points : [];
  if (!points.length) return '';

  const mode = HEALTH_SNAPSHOT_CHART_MODES.includes(chartMode) ? chartMode : 'combo';
  const showWeight = visibleSeries.weight !== false && (model.counts?.weightCount || 0) > 0;
  const showSleep = visibleSeries.sleepHours !== false && (model.counts?.sleepCount || 0) > 0;
  const showSteps = visibleSeries.steps !== false && (model.counts?.stepsCount || 0) > 0;

  if (!showWeight && !showSleep && !showSteps) {
    return '<p class="text-xs text-slate-500 py-6 text-center">ยังไม่มีข้อมูลในช่วงเวลานี้</p>';
  }

  const padL = 46;
  const padR = 44;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const n = points.length;
  const slotW = plotW / n;
  const xCenter = i => padL + (i + 0.5) * slotW;
  const normY = (val, domain) => {
    const span = domain.max - domain.min || 1;
    const ratio = clamp((val - domain.min) / span, 0, 1);
    return padT + plotH - ratio * plotH;
  };
  const zeroY = padT + plotH;

  // Subtle horizontal grid guides
  const gridHtml = [0.25, 0.5, 0.75].map(frac => {
    const gy = (padT + plotH * frac).toFixed(1);
    return `<line x1="${padL}" x2="${width - padR}" y1="${gy}" y2="${gy}" stroke="${palette.trackEmpty}" stroke-width="1" stroke-dasharray="2 3"/>`;
  }).join('') + `<line x1="${padL}" x2="${width - padR}" y1="${zeroY.toFixed(1)}" y2="${zeroY.toFixed(1)}" stroke="${palette.trackEmpty}" stroke-width="1"/>`;

  let seriesHtml = '';

  if (mode === 'bar') {
    const barDefs = [
      showWeight ? { key: 'weight', domain: model.domains.weight, cls: 'hs-bar hs-bar-weight', fill: palette.brandDark, stroke: palette.brandDark } : null,
      showSleep ? { key: 'sleepHours', domain: model.domains.sleepHours, cls: 'hs-bar hs-bar-sleep', fill: palette.success, stroke: palette.success } : null,
      showSteps ? { key: 'steps', domain: model.domains.steps, cls: 'hs-bar hs-step-bar hs-bar-steps', fill: palette.brandSoft, stroke: palette.primary400 } : null
    ].filter(Boolean);

    const kCount = barDefs.length;
    const maxGroupW = Math.max(4, slotW - (n > 14 ? 2 : 4));
    const groupW = Math.min(kCount === 1 ? 18 : 28, Math.max(4.5, Math.min(maxGroupW, slotW * 0.72)));
    const barGap = kCount > 1 ? (slotW < 14 ? 0.8 : 1.6) : 0;
    const barW = Math.max(2, (groupW - barGap * (kCount - 1)) / kCount);
    const rx = barW < 5 ? 1.2 : 2.8;

    seriesHtml = points.map((p, i) => {
      const startX = xCenter(i) - groupW / 2;
      return barDefs.map((def, sIdx) => {
        const val = p[def.key];
        if (val === null || val === undefined) return '';
        const bx = startX + sIdx * (barW + barGap);
        const by = normY(val, def.domain);
        const bh = Math.max(val > 0 ? 4 : 0, zeroY - by);
        return `<rect class="${def.cls}" data-chart-idx="${i}" x="${bx.toFixed(1)}" y="${(zeroY - bh).toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="${rx}" fill="${def.fill}" stroke="${def.stroke}" stroke-width="0.85"/>`;
      }).join('');
    }).join('');
  } else {
    // Steps layer: bars in 'combo', crisp sky-blue polyline + nodes in 'line'
    let stepsHtml = '';
    if (showSteps) {
      if (mode === 'line') {
        const stepPts = points
          .map((p, i) => ({ x: xCenter(i), y: p.steps !== null ? normY(p.steps, model.domains.steps) : null, i }))
          .filter(pt => pt.y !== null);
        const poly = stepPts.map(pt => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
        stepsHtml = `${stepPts.length >= 2 ? `<polyline points="${poly}" fill="none" stroke="${palette.brandStrong}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` : ''}` +
          stepPts.map(pt => `<circle class="hs-dot-halo" data-chart-idx="${pt.i}" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="8" fill="${palette.brandStrong}" opacity="0"/><circle class="hs-dot hs-dot-steps" data-chart-idx="${pt.i}" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="3.4" fill="${palette.brandStrong}" stroke="#FFFFFF" stroke-width="1.4"/>`).join('');
      } else {
        const barW = Math.min(18, Math.max(3.5, slotW * 0.52));
        const rx = barW < 6 ? 1.5 : 3.5;
        stepsHtml = points.map((p, i) => {
          if (p.steps === null) return '';
          const bx = xCenter(i) - barW / 2;
          const by = normY(p.steps, model.domains.steps);
          const bh = Math.max(p.steps > 0 ? 3 : 0, zeroY - by);
          return `<rect class="hs-step-bar" data-chart-idx="${i}" x="${bx.toFixed(1)}" y="${(zeroY - bh).toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="${rx}" fill="${palette.brandSoft}" stroke="${palette.primary400}" stroke-width="0.75"/>`;
        }).join('');
      }
    }

    // Sleep dashed teal line + hollow-center nodes + selection halo
    let sleepHtml = '';
    if (showSleep) {
      const sleepPts = points
        .map((p, i) => ({ x: xCenter(i), y: p.sleepHours !== null ? normY(p.sleepHours, model.domains.sleepHours) : null, i, val: p.sleepHours }))
        .filter(pt => pt.y !== null);
      const poly = sleepPts.map(pt => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
      sleepHtml = `${sleepPts.length >= 2 ? `<polyline points="${poly}" fill="none" stroke="${palette.success}" stroke-width="2.1" stroke-dasharray="5 3" stroke-linecap="round" stroke-linejoin="round"/>` : ''}` +
        sleepPts.map(pt => `<circle class="hs-dot-halo" data-chart-idx="${pt.i}" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="8" fill="${palette.success}" opacity="0"/><circle class="hs-dot hs-dot-sleep" data-chart-idx="${pt.i}" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="3.6" fill="#FFFFFF" stroke="${palette.success}" stroke-width="2"/>`).join('');
    }

    // Weight solid dark-navy line + crisp solid dots + selection halo
    let weightHtml = '';
    if (showWeight) {
      const weightPts = points
        .map((p, i) => ({ x: xCenter(i), y: p.weight !== null ? normY(p.weight, model.domains.weight) : null, i, val: p.weight }))
        .filter(pt => pt.y !== null);
      const poly = weightPts.map(pt => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
      weightHtml = `${weightPts.length >= 2 ? `<polyline points="${poly}" fill="none" stroke="${palette.brandDark}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>` : ''}` +
        weightPts.map(pt => `<circle class="hs-dot-halo" data-chart-idx="${pt.i}" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="8.5" fill="${palette.brandDark}" opacity="0"/><circle class="hs-dot hs-dot-weight" data-chart-idx="${pt.i}" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4" fill="${palette.brandDark}" stroke="#FFFFFF" stroke-width="1.6"/>`).join('');
    }

    seriesHtml = `${stepsHtml}${sleepHtml}${weightHtml}`;
  }

  // Layer 4: Outer axis cues (compact, non-overlapping)
  let leftAxisHtml = '';
  if (showWeight) {
    leftAxisHtml = `
      <text x="${padL - 5}" y="${padT + 4}" font-size="9.5" font-weight="600" fill="${palette.brandDark}" text-anchor="end">${esc(model.domains.weight.max)} กก.</text>
      <text x="${padL - 5}" y="${zeroY}" font-size="9.5" fill="${palette.axis}" text-anchor="end">${esc(model.domains.weight.min)} กก.</text>`;
  } else if (showSleep) {
    leftAxisHtml = `
      <text x="${padL - 5}" y="${padT + 4}" font-size="9.5" font-weight="600" fill="${palette.successFg}" text-anchor="end">${esc(model.domains.sleepHours.max)} ชม.</text>
      <text x="${padL - 5}" y="${zeroY}" font-size="9.5" fill="${palette.axis}" text-anchor="end">${esc(model.domains.sleepHours.min)} ชม.</text>`;
  }

  let rightAxisHtml = '';
  if (showSteps) {
    rightAxisHtml = `
      <text x="${width - padR + 5}" y="${padT + 4}" font-size="9.5" font-weight="600" fill="${palette.brandStrong}" text-anchor="start">${esc(formatCompactSteps(model.domains.steps.max))}</text>
      <text x="${width - padR + 5}" y="${zeroY}" font-size="9.5" fill="${palette.axisSubtle}" text-anchor="start">0 ก้าว</text>`;
  } else if (showSleep && showWeight) {
    rightAxisHtml = `
      <text x="${width - padR + 5}" y="${padT + 4}" font-size="9.5" font-weight="600" fill="${palette.successFg}" text-anchor="start">${esc(model.domains.sleepHours.max)} ชม.</text>
      <text x="${width - padR + 5}" y="${zeroY}" font-size="9.5" fill="${palette.axisSubtle}" text-anchor="start">${esc(model.domains.sleepHours.min)} ชม.</text>`;
  }

  // Layer 5: X-axis dates
  const xTickIndices = n <= 7
    ? points.map((_, idx) => idx)
    : [...new Set([0, Math.floor((n - 1) / 2), n - 1])];
  const xLabelsHtml = xTickIndices.map(idx => {
    const pt = points[idx];
    const anchor = idx === 0 && n > 7 ? 'start' : (idx === n - 1 && n > 7 ? 'end' : 'middle');
    const tx = idx === 0 && n > 7 ? padL : (idx === n - 1 && n > 7 ? width - padR : xCenter(idx));
    return `<text x="${tx.toFixed(1)}" y="${height - 8}" font-size="9.5" fill="${palette.axisSubtle}" text-anchor="${anchor}">${esc(pt.shortDate)}</text>`;
  }).join('');

  // Layer 6: Non-overlapping widened interactive hitboxes + structured multi-metric tooltip rows
  const activeIndices = points
    .map((p, i) => ((showWeight && p.weight !== null) || (showSleep && p.sleepHours !== null) || (showSteps && p.steps !== null) ? i : -1))
    .filter(i => i >= 0);

  const halfHitMin = Math.max(slotW / 2, 16);
  const guidesAndHitsHtml = activeIndices.map((i, activePos) => {
    const p = points[i];
    const cxNum = xCenter(i);
    const prevCx = activePos > 0 ? xCenter(activeIndices[activePos - 1]) : null;
    const nextCx = activePos < activeIndices.length - 1 ? xCenter(activeIndices[activePos + 1]) : null;
    const leftEdge = Math.max(padL, prevCx !== null ? Math.max(cxNum - halfHitMin, (prevCx + cxNum) / 2) : cxNum - halfHitMin);
    const rightEdge = Math.min(width - padR, nextCx !== null ? Math.min(cxNum + halfHitMin, (cxNum + nextCx) / 2) : cxNum + halfHitMin);
    const hx = leftEdge.toFixed(1);
    const hw = Math.max(4, rightEdge - leftEdge).toFixed(1);

    const visibleParts = [];
    if (showWeight && p.weight !== null) visibleParts.push(`น้ำหนัก ${p.weight} กก.`);
    if (showSleep && p.sleepHours !== null) visibleParts.push(`นอน ${p.sleepHours} ชม.`);
    if (showSteps && p.steps !== null) visibleParts.push(`${p.steps.toLocaleString()} ก้าว`);
    const allParts = [];
    if (p.weight !== null) allParts.push(`น้ำหนัก ${p.weight} กก.`);
    if (p.sleepHours !== null) allParts.push(`นอน ${p.sleepHours} ชม.`);
    if (p.steps !== null) allParts.push(`${p.steps.toLocaleString()} ก้าว`);

    const weightShape = mode === 'bar' ? 'bar' : 'dot';
    const sleepShape = mode === 'bar' ? 'bar' : 'ring';
    const stepsShape = mode === 'line' ? 'dot' : 'bar';
    const tipText = `${p.shortDate} · ${(visibleParts.length ? visibleParts : allParts).join(' · ')}`;
    const tipRows = [
      { label: 'น้ำหนัก', value: p.weight !== null ? `${p.weight} กก.` : '—', color: palette.brandDark, shape: weightShape, muted: p.weight === null },
      { label: 'การนอน', value: p.sleepHours !== null ? `${p.sleepHours} ชม.` : '—', color: palette.success, shape: sleepShape, muted: p.sleepHours === null },
      { label: 'ก้าวเดิน', value: p.steps !== null ? `${p.steps.toLocaleString()} ก้าว` : '—', color: palette.brandStrong, shape: stepsShape, muted: p.steps === null }
    ];
    const tipColor = (showWeight && p.weight !== null)
      ? palette.brandDark
      : ((showSleep && p.sleepHours !== null) ? palette.success : palette.brand);
    const cx = cxNum.toFixed(1);

    return `<g>
      <line class="hs-guide" data-chart-idx="${i}" x1="${cx}" x2="${cx}" y1="${padT}" y2="${zeroY}" stroke="${palette.brand}" stroke-width="1" stroke-dasharray="2 2" aria-hidden="true"/>
      <rect x="${hx}" y="${padT}" width="${hw}" height="${plotH}" fill="transparent" tabindex="0" role="button" data-chart-idx="${i}" data-chart-tip="${esc(tipText)}" data-chart-sub="${esc(p.fullDate)}" data-chart-rows="${esc(JSON.stringify(tipRows))}" data-chart-color="${esc(tipColor)}" aria-label="${esc(tipText)}"><title>${esc(tipText)}</title></rect>
    </g>`;
  }).join('');

  const activeNames = [
    showWeight ? 'น้ำหนัก' : '',
    showSleep ? 'การนอน' : '',
    showSteps ? 'ก้าวเดิน' : ''
  ].filter(Boolean).join(' ');
  const modeLabel = mode === 'line' ? 'กราฟเส้น' : (mode === 'bar' ? 'กราฟแท่ง' : 'กราฟผสม');
  const svgRole = activeIndices.length > 0 ? 'group' : 'img';
  const decorativeOpen = activeIndices.length > 0 ? '<g aria-hidden="true">' : '<g>';

  return `<svg viewBox="0 0 ${width} ${height}" class="w-full h-auto hs-svg hs-svg--${mode}" data-hs-chart-mode="${mode}" role="${svgRole}" aria-label="${esc(`กราฟภาพรวมสุขภาพ ${model.days} วัน (${modeLabel}): ${activeNames}`)}">
    ${decorativeOpen}
      ${gridHtml}
      ${seriesHtml}
      ${leftAxisHtml}
      ${rightAxisHtml}
      ${xLabelsHtml}
    </g>
    ${guidesAndHitsHtml}
  </svg>`;
}
