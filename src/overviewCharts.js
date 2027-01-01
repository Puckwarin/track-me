import { state, registerAccountResetHook } from './state.js';
import { barChartSvg, getChartPalette, lineChartSvg } from './chartPrimitives.js';
import { iconSvg } from './icons.js';
import { bindChartInspector, emptyState } from './ui.js';
import { esc, round1, toast } from './util.js';
import { getScopedOverviewRange, setScopedOverviewRange } from './storageIsolation.js';

export const OVERVIEW_CATEGORIES = [
  {
    key: 'food',
    label: 'การกิน',
    icon: 'food',
    page: 'food',
    subMetrics: [
      { key: 'cal', label: 'พลังงาน (kcal)', short: 'kcal', unit: 'kcal', decimals: 0 },
      { key: 'protein', label: 'โปรตีน (g)', short: 'โปรตีน', unit: 'g', decimals: 1 }
    ]
  },
  {
    key: 'sleep',
    label: 'การนอน',
    icon: 'sleep',
    page: 'body',
    subMetrics: [
      { key: 'sleepHours', label: 'ชั่วโมงนอน (ชม.)', short: 'นอน', unit: 'ชม.', decimals: 1 }
    ]
  },
  {
    key: 'steps',
    label: 'ก้าวเดิน',
    icon: 'steps',
    page: 'body',
    subMetrics: [
      { key: 'steps', label: 'ก้าวเดิน (ก้าว)', short: 'ก้าว', unit: 'ก้าว', decimals: 0 }
    ]
  },
  {
    key: 'workout',
    label: 'ออกกำลังกาย',
    icon: 'workout',
    page: 'workout',
    subMetrics: [
      { key: 'minutes', label: 'ระยะเวลา (นาที)', short: 'นาที', unit: 'นาที', decimals: 0 },
      { key: 'count', label: 'จำนวนครั้ง', short: 'ครั้ง', unit: 'ครั้ง', decimals: 0 }
    ]
  },
  {
    key: 'finance',
    label: 'รายรับ-รายจ่าย',
    icon: 'expense',
    page: 'expense',
    subMetrics: [
      { key: 'expense', label: 'รายจ่าย (บาท)', short: 'รายจ่าย', unit: 'บาท', decimals: 0 },
      { key: 'income', label: 'รายรับ (บาท)', short: 'รายรับ', unit: 'บาท', decimals: 0 },
      { key: 'net', label: 'สุทธิ (บาท)', short: 'สุทธิ', unit: 'บาท', decimals: 0 }
    ]
  },
  {
    key: 'body',
    label: 'น้ำหนัก & สัดส่วน',
    icon: 'body',
    page: 'body',
    subMetrics: [
      { key: 'weight', label: 'น้ำหนัก (กก.)', short: 'น้ำหนัก', unit: 'กก.', decimals: 1 },
      { key: 'waist', label: 'รอบเอว (ซม.)', short: 'เอว', unit: 'ซม.', decimals: 1 },
      { key: 'hip', label: 'สะโพก (ซม.)', short: 'สะโพก', unit: 'ซม.', decimals: 1 },
      { key: 'bust', label: 'รอบอก (ซม.)', short: 'อก', unit: 'ซม.', decimals: 1 },
      { key: 'arm', label: 'รอบแขน (ซม.)', short: 'แขน', unit: 'ซม.', decimals: 1 },
      { key: 'thigh', label: 'รอบขา (ซม.)', short: 'ขา', unit: 'ซม.', decimals: 1 }
    ]
  }
];

export const OVERVIEW_COMPARE_MODES = ['overlay', 'grid', 'table'];

const PREFS_PREFIX = 'trackme_overview_compare_v1:';
const ALL_CAT_KEYS = OVERVIEW_CATEGORIES.map(c => c.key);

let prefsUid = null;
let cachedPrefs = defaultPrefs();
let lastOverviewRange = null;

export function resetOverviewChartsState() {
  prefsUid = null;
  cachedPrefs = defaultPrefs();
  lastOverviewRange = null;
}

registerAccountResetHook(resetOverviewChartsState);

function defaultPrefs() {
  return {
    categories: [...ALL_CAT_KEYS],
    compareMode: 'overlay',
    subMetrics: {
      food: 'cal',
      sleep: 'sleepHours',
      steps: 'steps',
      workout: 'minutes',
      finance: 'expense',
      body: 'weight'
    },
    onlyLoggedRows: true
  };
}

export function getOverviewComparePrefs() {
  const uid = state.uid || 'anon';
  if (uid !== prefsUid) {
    prefsUid = uid;
    cachedPrefs = defaultPrefs();
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(PREFS_PREFIX + uid);
        if (raw) {
          const parsed = JSON.parse(raw);
          const cats = Array.isArray(parsed?.categories)
            ? parsed.categories.filter(k => ALL_CAT_KEYS.includes(k))
            : [];
          if (cats.length) cachedPrefs.categories = [...new Set(cats)];
          if (OVERVIEW_COMPARE_MODES.includes(parsed?.compareMode)) {
            cachedPrefs.compareMode = parsed.compareMode;
          }
          if (parsed?.subMetrics && typeof parsed.subMetrics === 'object') {
            for (const cat of OVERVIEW_CATEGORIES) {
              const cand = parsed.subMetrics[cat.key];
              if (cat.subMetrics.some(s => s.key === cand)) {
                cachedPrefs.subMetrics[cat.key] = cand;
              }
            }
          }
          if (typeof parsed?.onlyLoggedRows === 'boolean') {
            cachedPrefs.onlyLoggedRows = parsed.onlyLoggedRows;
          }
        }
      } catch {}
    }
  }
  return cachedPrefs;
}

function saveOverviewComparePrefs(next) {
  const uid = state.uid || 'anon';
  prefsUid = uid;
  cachedPrefs = next;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(PREFS_PREFIX + uid, JSON.stringify(next));
    } catch {}
  }
}

export function saveLastOverviewRange({ from, to, label = '' }) {
  if (!from || !to) return;
  const uid = state.uid || null;
  lastOverviewRange = { from, to, label, uid };
  if (uid) setScopedOverviewRange(uid, { from, to, label });
}

export function getLastOverviewRange() {
  const uid = state.uid || null;
  if (!uid) return null;
  if (lastOverviewRange && lastOverviewRange.uid === uid) return lastOverviewRange;
  const scoped = getScopedOverviewRange(uid);
  if (scoped?.from && scoped?.to) {
    lastOverviewRange = { ...scoped, uid };
    return lastOverviewRange;
  }
  return null;
}

function getCategoryColors(palette) {
  return {
    food: palette.brandDark,
    sleep: '#5B6AD0',
    steps: palette.success,
    workout: palette.warning,
    finance: palette.error,
    financeIncome: palette.success,
    body: palette.brand
  };
}

function resolveRowValue(row, catKey, subKey, { granularity = 'daily' } = {}) {
  if (!row) return null;
  if (catKey === 'food') {
    const val = subKey === 'protein'
      ? (granularity === 'monthly' ? row.proteinAvgPerLoggedDay : row.protein)
      : (granularity === 'monthly' ? row.calAvgPerLoggedDay : row.cal);
    return typeof val === 'number' && Number.isFinite(val) ? val : null;
  }
  if (catKey === 'sleep') {
    const val = granularity === 'monthly' ? row.sleepAvg : row.sleepHours;
    return typeof val === 'number' && Number.isFinite(val) ? val : null;
  }
  if (catKey === 'steps') {
    const val = granularity === 'monthly' ? row.stepsAvg : row.steps;
    return typeof val === 'number' && Number.isFinite(val) ? val : null;
  }
  if (catKey === 'workout') {
    if (row.isFuture) return null;
    const val = subKey === 'count' ? row.workoutCount : (row.workoutMinutes ?? row.workoutMin);
    return typeof val === 'number' && Number.isFinite(val) ? val : 0;
  }
  if (catKey === 'finance') {
    if (row.isFuture) return null;
    if (subKey === 'income') return typeof row.incomeTotal === 'number' ? row.incomeTotal : 0;
    if (subKey === 'net') return typeof row.netTotal === 'number' ? row.netTotal : (typeof row.net === 'number' ? row.net : 0);
    return typeof row.expenseTotal === 'number' ? row.expenseTotal : 0;
  }
  if (catKey === 'body') {
    const k = subKey || 'weight';
    const val = k === 'weight' && granularity === 'monthly'
      ? (row.weightLatest ?? row.weight)
      : row[k];
    return typeof val === 'number' && Number.isFinite(val) ? val : null;
  }
  return null;
}

function formatMetricVal(val, { unit = '', decimals = 0, isMoney = false, signed = false } = {}) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const rounded = decimals > 0 ? round1(val) : Math.round(val);
  const absFormatted = decimals > 0 ? Math.abs(rounded).toFixed(decimals) : Math.abs(rounded).toLocaleString();
  const sign = rounded < 0 ? '-' : (signed && rounded > 0 ? '+' : '');
  if (isMoney) return `${sign}฿${absFormatted}`;
  return `${sign}${absFormatted}${unit ? ` ${unit}` : ''}`;
}

function getSubMeta(catKey, subKey) {
  const cat = OVERVIEW_CATEGORIES.find(c => c.key === catKey);
  if (!cat) return { key: subKey, label: catKey, short: catKey, unit: '', decimals: 0 };
  return cat.subMetrics.find(s => s.key === subKey) || cat.subMetrics[0];
}

function formatSummaryMetric(catKey, subKey, rows, granularity, targets) {
  const meta = getSubMeta(catKey, subKey);
  const rawVals = rows
    .map(r => resolveRowValue(r, catKey, subKey, { granularity }))
    .filter(v => v !== null);

  if (!rawVals.length) return 'ไม่มีข้อมูล';

  if (catKey === 'workout') {
    const positive = rawVals.filter(v => v > 0);
    if (!positive.length) return 'ไม่มีบันทึก';
    const total = positive.reduce((a, b) => a + b, 0);
    return `รวม ${total.toLocaleString()} ${meta.unit}`;
  }
  if (catKey === 'finance') {
    const totalExp = rows.reduce((s, r) => s + (r.expenseTotal || 0), 0);
    const totalInc = rows.reduce((s, r) => s + (r.incomeTotal || 0), 0);
    if (!totalExp && !totalInc) return 'ไม่มีรายการ';
    if (subKey === 'income') return `รวม ฿${Math.round(totalInc).toLocaleString()}`;
    if (subKey === 'net') {
      const net = Math.round(totalInc - totalExp);
      return `สุทธิ ${net >= 0 ? '+' : '-'}฿${Math.abs(net).toLocaleString()}`;
    }
    return `จ่าย ฿${Math.round(totalExp).toLocaleString()}`;
  }
  if (catKey === 'body') {
    const first = rawVals[0];
    const last = rawVals[rawVals.length - 1];
    const diff = rawVals.length >= 2 ? round1(last - first) : null;
    const base = `ล่าสุด ${formatMetricVal(last, meta)}`;
    if (diff === null || diff === 0) return base;
    return `${base} (${diff > 0 ? '+' : ''}${diff})`;
  }
  const avgVal = rawVals.reduce((a, b) => a + b, 0) / rawVals.length;
  const avgStr = `เฉลี่ย ${formatMetricVal(avgVal, meta)}`;
  if (catKey === 'food' && subKey === 'cal' && targets?.kcal) {
    return `${avgStr}/วัน`;
  }
  if (catKey === 'sleep') return `${avgStr}/คืน`;
  if (catKey === 'steps') return `${avgStr}/วัน`;
  return avgStr;
}

function hasCategoryData(catKey, subKey, rows, granularity) {
  if (catKey === 'workout') {
    return rows.some(r => (r.workoutCount || 0) > 0 || (r.workoutMinutes || 0) > 0);
  }
  if (catKey === 'finance') {
    return rows.some(r => (r.expenseTotal || 0) > 0 || (r.incomeTotal || 0) > 0);
  }
  return rows.some(r => resolveRowValue(r, catKey, subKey, { granularity }) !== null);
}

function computeNormalizedSeries(rows, seriesList, granularity) {
  return seriesList.map(series => {
    const vals = rows.map(r => {
      const v = resolveRowValue(r, series.catKey, series.subKey, { granularity });
      if (series.catKey === 'workout' || series.catKey === 'finance') {
        return v === 0 ? (r.isFuture ? null : 0) : v;
      }
      return v;
    });
    const valid = vals.filter(v => v !== null);
    let min = valid.length ? Math.min(...valid) : 0;
    let max = valid.length ? Math.max(...valid) : 1;
    if (series.catKey === 'workout' || (series.catKey === 'finance' && series.subKey !== 'net')) {
      min = 0;
    }
    if (max - min < 0.001) {
      if (max === 0) {
        max = 1;
      } else {
        min = Math.max(0, min * 0.85);
        max = max * 1.15;
      }
    }
    const span = max - min || 1;
    const normalized = vals.map(v => (v === null ? null : ((v - min) / span)));
    return {
      ...series,
      rawVals: vals,
      normalized,
      hasData: valid.some(v => v !== 0) || (series.catKey !== 'workout' && series.catKey !== 'finance' && valid.length > 0)
    };
  });
}

export function renderMultiCategoryOverlaySvg(rows = [], {
  categories = ALL_CAT_KEYS,
  subMetrics = {},
  granularity = 'daily',
  palette = getChartPalette(),
  width = 600,
  height = 220
} = {}) {
  if (!rows.length) {
    return '<p class="text-xs text-slate-500 py-4 text-center">ยังไม่มีข้อมูลในช่วงเวลานี้</p>';
  }
  const colors = getCategoryColors(palette);
  const seriesDefs = categories.map(catKey => {
    const subKey = subMetrics[catKey] || OVERVIEW_CATEGORIES.find(c => c.key === catKey)?.subMetrics[0]?.key;
    const meta = getSubMeta(catKey, subKey);
    return {
      catKey,
      subKey,
      label: catKey === 'body' || catKey === 'finance' || catKey === 'food' || catKey === 'workout'
        ? meta.short
        : (OVERVIEW_CATEGORIES.find(c => c.key === catKey)?.label || catKey),
      fullLabel: OVERVIEW_CATEGORIES.find(c => c.key === catKey)?.label || catKey,
      unit: meta.unit,
      decimals: meta.decimals,
      isMoney: catKey === 'finance',
      signed: catKey === 'finance' && subKey === 'net',
      color: colors[catKey] || palette.brandDark,
      dashed: catKey === 'sleep'
    };
  });

  const computed = computeNormalizedSeries(rows, seriesDefs, granularity).filter(s => s.hasData);
  if (!computed.length) {
    return emptyState({
      icon: 'overview',
      title: 'ยังไม่มีข้อมูลในหมวดหมู่ที่เลือกสำหรับช่วงเวลานี้',
      description: 'ลองเลือกหมวดหมู่อื่นด้านบน หรือเปลี่ยนช่วงเวลาที่ต้องการเปรียบเทียบ'
    });
  }

  const padL = 22;
  const padR = 22;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const n = rows.length;
  const xAt = i => padL + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const yAt = ratio => padT + plotH - (Math.max(0, Math.min(1, ratio)) * (plotH * 0.84) + plotH * 0.08);

  const gridLines = [0.25, 0.5, 0.75].map(r => {
    const y = (padT + plotH - r * plotH).toFixed(1);
    return `<line x1="${padL}" x2="${width - padR}" y1="${y}" y2="${y}" stroke="${palette.trackEmpty}" stroke-dasharray="3 3" stroke-width="1"/>`;
  }).join('');

  const pathsHtml = computed.map(series => {
    const pts = [];
    const segments = [];
    let currentSeg = [];
    series.normalized.forEach((ratio, idx) => {
      if (ratio === null) {
        if (currentSeg.length) {
          segments.push(currentSeg);
          currentSeg = [];
        }
        return;
      }
      const x = xAt(idx).toFixed(1);
      const y = yAt(ratio).toFixed(1);
      currentSeg.push(`${x},${y}`);
      pts.push({ idx, x, y, raw: series.rawVals[idx] });
    });
    if (currentSeg.length) segments.push(currentSeg);

    const lines = segments
      .filter(seg => seg.length >= 2)
      .map(seg => `<polyline points="${seg.join(' ')}" fill="none" stroke="${series.color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"${series.dashed ? ' stroke-dasharray="5 3"' : ''}/>`)
      .join('');

    const dots = pts.map(p => `<circle cx="${p.x}" cy="${p.y}" r="${n > 18 ? 2.6 : 3.4}" fill="${series.color}" data-chart-idx="${p.idx}" class="ov-dot"/>`).join('');

    return `<g>${lines}${dots}</g>`;
  }).join('');

  const slotW = n > 1 ? plotW / (n - 1) : plotW;
  const hitColsHtml = rows.map((row, idx) => {
    const cx = xAt(idx);
    const hitX = n === 1 ? padL : Math.max(padL - 8, cx - slotW / 2);
    const hitW = n === 1 ? plotW : Math.min(width - padR + 8 - hitX, slotW);
    const rowTitle = granularity === 'monthly'
      ? row.label
      : (row.fullDate || row.shortDate || row.label);
    const payload = computed.map(series => {
      const val = series.rawVals[idx];
      const muted = val === null || ((series.catKey === 'workout' || series.catKey === 'finance') && val === 0);
      return {
        label: series.label,
        value: muted && val === null ? '—' : formatMetricVal(val, series),
        color: series.color,
        shape: series.dashed ? 'dash' : 'dot',
        muted: val === null
      };
    });
    const summaryTip = `${rowTitle}: ${payload.filter(p => !p.muted).map(p => `${p.label} ${p.value}`).join(' · ') || 'ไม่มีข้อมูล'}`;
    return `<rect x="${hitX.toFixed(1)}" y="${padT}" width="${Math.max(8, hitW).toFixed(1)}" height="${plotH}" fill="transparent" tabindex="0" role="button" data-chart-idx="${idx}" data-chart-tip="${esc(summaryTip)}" data-chart-sub="${esc(rowTitle)}" data-chart-rows="${esc(JSON.stringify(payload))}" aria-label="${esc(summaryTip)}"><title>${esc(summaryTip)}</title></rect>`;
  }).join('');

  const xLabelsHtml = rows.map((row, idx) => {
    const show = n <= 12 || idx === 0 || idx === n - 1 || idx % 5 === 0;
    if (!show) return '';
    const xLabel = granularity === 'monthly'
      ? row.label
      : (n <= 7 ? `${row.dowLabel || ''} ${row.dayNum || ''}`.trim() : String(row.dayNum || row.label));
    return `<text x="${xAt(idx).toFixed(1)}" y="${height - 7}" font-size="9.5" fill="${palette.axisSubtle}" text-anchor="middle">${esc(xLabel)}</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${width} ${height}" class="w-full h-auto" role="group" aria-label="กราฟเปรียบเทียบแนวโน้มหลายหมวดหมู่">
    <g aria-hidden="true">
      ${gridLines}
      ${pathsHtml}
      ${xLabelsHtml}
    </g>
    ${hitColsHtml}
  </svg>`;
}

export function renderFinanceGroupedBarSvg(rows = [], {
  granularity = 'daily',
  palette = getChartPalette(),
  width = 360,
  height = 165
} = {}) {
  const hasAny = rows.some(r => (r.expenseTotal || 0) > 0 || (r.incomeTotal || 0) > 0);
  if (!hasAny) {
    return '<p class="text-xs text-slate-500 py-4 text-center">ไม่มีรายการรายรับ-รายจ่ายในช่วงนี้</p>';
  }

  const maxVal = Math.max(
    ...rows.flatMap(r => [r.incomeTotal || 0, r.expenseTotal || 0]),
    1
  );
  const padL = 36;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const n = Math.max(1, rows.length);
  const slotW = plotW / n;
  const pairW = Math.max(4, slotW * 0.72);
  const barW = Math.max(1.5, (pairW - 1.5) / 2);
  const yAt = v => padT + plotH - (Math.max(0, v) / maxVal) * plotH;
  const zeroY = yAt(0);

  const barsHtml = rows.map((r, i) => {
    const inc = r.incomeTotal || 0;
    const exp = r.expenseTotal || 0;
    const net = inc - exp;
    const startX = padL + i * slotW + (slotW - pairW) / 2;
    const incY = yAt(inc);
    const expY = yAt(exp);
    const lbl = granularity === 'monthly' ? r.label : (n <= 7 ? (r.dowLabel || r.label) : String(r.dayNum || r.label));
    const showX = n <= 12 || i === 0 || i === n - 1 || i % 5 === 0;
    const rowTitle = granularity === 'monthly' ? r.label : (r.fullDate || r.shortDate || r.label);
    const payload = [
      { label: 'รับ', value: `฿${Math.round(inc).toLocaleString()}`, color: palette.success, shape: 'bar' },
      { label: 'จ่าย', value: `฿${Math.round(exp).toLocaleString()}`, color: palette.error, shape: 'bar' },
      { label: 'สุทธิ', value: `${net >= 0 ? '+' : '-'}฿${Math.abs(Math.round(net)).toLocaleString()}`, color: net >= 0 ? palette.successFg : palette.errorFg, shape: 'dot' }
    ];
    const tip = `${rowTitle}: รับ ฿${Math.round(inc).toLocaleString()} · จ่าย ฿${Math.round(exp).toLocaleString()}`;

    return `<g>
      <rect x="${startX.toFixed(1)}" y="${(inc > 0 ? incY : zeroY - 1.5).toFixed(1)}" width="${barW.toFixed(1)}" height="${(inc > 0 ? Math.max(2, zeroY - incY) : 1.5).toFixed(1)}" rx="2" fill="${palette.success}" opacity="${inc > 0 ? '0.9' : '0.3'}"></rect>
      <rect x="${(startX + barW + 1.5).toFixed(1)}" y="${(exp > 0 ? expY : zeroY - 1.5).toFixed(1)}" width="${barW.toFixed(1)}" height="${(exp > 0 ? Math.max(2, zeroY - expY) : 1.5).toFixed(1)}" rx="2" fill="${palette.error}" opacity="${exp > 0 ? '0.9' : '0.3'}"></rect>
      <rect x="${(padL + i * slotW).toFixed(1)}" y="${padT}" width="${Math.max(8, slotW).toFixed(1)}" height="${plotH}" fill="transparent" tabindex="0" role="button" data-chart-tip="${esc(tip)}" data-chart-sub="${esc(rowTitle)}" data-chart-rows="${esc(JSON.stringify(payload))}" aria-label="${esc(tip)}"><title>${esc(tip)}</title></rect>
      ${showX ? `<text x="${(padL + i * slotW + slotW / 2).toFixed(1)}" y="${height - 7}" font-size="9.5" fill="${palette.axisSubtle}" text-anchor="middle">${esc(lbl)}</text>` : ''}
    </g>`;
  }).join('');

  return `<svg viewBox="0 0 ${width} ${height}" class="w-full h-auto" role="group" aria-label="กราฟรายรับเทียบรายจ่าย">
    ${barsHtml}
    <g aria-hidden="true">
      <text x="4" y="${(padT + 8).toFixed(1)}" font-size="9.5" fill="${palette.axis}">${esc(Math.round(maxVal).toLocaleString())}</text>
      <text x="4" y="${zeroY.toFixed(1)}" font-size="9.5" fill="${palette.axisSubtle}">0</text>
    </g>
  </svg>`;
}

function renderSingleCategoryChart(rows, catKey, subKey, { granularity, targets, palette, wide = false }) {
  const colors = getCategoryColors(palette);
  const n = rows.length;
  const xFmt = (row) => granularity === 'monthly'
    ? row.label
    : (n <= 7 ? (row.dowLabel || row.label) : String(row.dayNum || row.label));
  const xFilter = (_row, i, total) => total <= 12 || i === 0 || i === total - 1 || i % 5 === 0;
  const chartW = wide ? 560 : 360;
  const chartH = wide ? 175 : 155;

  if (catKey === 'finance') {
    if (subKey === 'net') {
      const data = rows.map(r => ({
        ...r,
        _lbl: xFmt(r),
        _val: r.netTotal ?? r.net ?? 0
      }));
      return lineChartSvg({
        data,
        labelKey: '_lbl',
        valueKey: '_val',
        color: palette.brandDark,
        unit: 'บาท',
        decimals: 0,
        width: chartW,
        height: chartH,
        xAxisMode: n > 14 ? 'ends' : 'all',
        xLabelFormatter: (r) => granularity === 'monthly' ? r.label : (r.shortDate || r.label),
        tipFormatter: (r) => `${granularity === 'monthly' ? r.label : (r.fullDate || r.shortDate)}: สุทธิ ${r._val >= 0 ? '+' : ''}฿${Math.round(r._val).toLocaleString()}`
      });
    }
    return renderFinanceGroupedBarSvg(rows, { granularity, palette, width: chartW, height: chartH });
  }

  const meta = getSubMeta(catKey, subKey);
  const mapped = rows.map(r => ({
    ...r,
    _lbl: xFmt(r),
    _val: resolveRowValue(r, catKey, subKey, { granularity })
  }));

  if (catKey === 'body' || catKey === 'sleep') {
    return lineChartSvg({
      data: mapped,
      labelKey: '_lbl',
      valueKey: '_val',
      color: colors[catKey],
      unit: meta.unit,
      decimals: meta.decimals,
      width: chartW,
      height: chartH,
      xAxisMode: n > 14 ? 'ends' : 'all',
      tipFormatter: (r, valStr) => `${granularity === 'monthly' ? r.label : (r.fullDate || r.shortDate)}: ${meta.short} ${valStr}`
    });
  }

  const targetVal = catKey === 'food'
    ? (subKey === 'protein' ? (targets?.protein || null) : (targets?.kcal || null))
    : (catKey === 'steps' ? 8000 : null);
  const targetLbl = catKey === 'food' && targetVal
    ? `เป้า ${Math.round(targetVal).toLocaleString()}`
    : (catKey === 'steps' ? 'เป้า 8,000' : '');

  return barChartSvg({
    data: mapped.map(r => ({ ...r, _barVal: r._val ?? 0 })),
    labelKey: '_lbl',
    valueKey: '_barVal',
    color: colors[catKey],
    unit: meta.unit,
    decimals: meta.decimals,
    width: chartW,
    height: chartH,
    padL: 34,
    padR: 16,
    padT: 14,
    padB: 26,
    showYAxis: wide || catKey !== 'food',
    targetValue: targetVal,
    targetLabel: targetLbl,
    xLabelFilter: xFilter,
    barColorFn: catKey === 'food' && subKey === 'cal' && targets?.kcal
      ? (row, _i, pal) => (row._barVal > targets.kcal * 1.1 ? pal.warning : pal.brandDark)
      : undefined,
    tipFormatter: (row) => {
      const dateLbl = granularity === 'monthly' ? row.label : (row.fullDate || row.shortDate || row.label);
      return `${dateLbl}: ${row._val != null ? formatMetricVal(row._val, meta) : 'ไม่มีข้อมูล'}`;
    },
    subFormatter: (row) => {
      if (catKey === 'food' && subKey === 'cal' && targets?.kcal) {
        if (!row._val) return 'ไม่มีบันทึก';
        return row._val > targets.kcal * 1.1 ? 'เกินเป้า' : (row._val < targets.kcal * 0.8 ? 'ต่ำกว่าเป้า' : 'ใกล้เคียงเป้า');
      }
      if (catKey === 'food' && granularity === 'monthly') {
        return row.foodDays ? `บันทึก ${row.foodDays} วัน` : 'ไม่มีบันทึก';
      }
      if (catKey === 'workout') {
        return row.workoutIntensityText || (row.workoutCount ? `${row.workoutCount} ครั้ง` : 'วันพัก');
      }
      return '';
    }
  });
}

function renderComparisonMatrixHtml(rows, {
  categories = ALL_CAT_KEYS,
  subMetrics = {},
  granularity = 'daily',
  onlyLoggedRows = true
} = {}) {
  const filteredRows = granularity === 'daily' && rows.length > 7 && onlyLoggedRows
    ? rows.filter(r => r.hasAny)
    : rows;

  const activeSet = new Set(categories);
  const bodyKey = subMetrics.body || 'weight';
  const bodyMeta = getSubMeta('body', bodyKey);

  const toggleBar = granularity === 'daily' && rows.length > 7
    ? `<div class="flex items-center justify-between gap-2 pb-2 text-xs text-slate-600">
        <span>แสดง ${filteredRows.length} จาก ${rows.length} วัน</span>
        <label class="inline-flex items-center gap-1.5 cursor-pointer select-none font-medium text-slate-700">
          <input type="checkbox" data-ov-only-logged class="accent-brand" ${onlyLoggedRows ? 'checked' : ''}>
          <span>แสดงเฉพาะวันที่มีบันทึก</span>
        </label>
      </div>`
    : '';

  if (!filteredRows.length) {
    return `${toggleBar}<p class="text-xs text-slate-500 py-4 text-center">ยังไม่มีรายการบันทึกในช่วงนี้</p>`;
  }

  const headCols = [
    `<th class="p-2 sticky left-0 bg-white z-10 border-r border-slate-100 whitespace-nowrap">${granularity === 'monthly' ? 'เดือน' : 'วันที่'}</th>`,
    activeSet.has('food') ? `<th class="p-2 text-right whitespace-nowrap">${granularity === 'monthly' ? 'kcal/วัน' : 'การกิน (kcal)'}</th><th class="p-2 text-right whitespace-nowrap">โปรตีน (g)</th>` : '',
    activeSet.has('sleep') ? '<th class="p-2 text-right whitespace-nowrap">นอน (ชม.)</th>' : '',
    activeSet.has('steps') ? '<th class="p-2 text-right whitespace-nowrap">ก้าวเดิน</th>' : '',
    activeSet.has('workout') ? '<th class="p-2 text-right whitespace-nowrap">ออกกำลัง</th>' : '',
    activeSet.has('finance') ? '<th class="p-2 text-right whitespace-nowrap">รายรับ</th><th class="p-2 text-right whitespace-nowrap">รายจ่าย</th><th class="p-2 text-right whitespace-nowrap">สุทธิ</th>' : '',
    activeSet.has('body') ? `<th class="p-2 text-right whitespace-nowrap">${esc(bodyMeta.label)}</th>${bodyKey !== 'weight' ? '<th class="p-2 text-right whitespace-nowrap">น้ำหนัก (กก.)</th>' : ''}` : ''
  ].filter(Boolean).join('');

  const bodyRows = filteredRows.map(r => {
    const firstCol = granularity === 'monthly'
      ? esc(r.label)
      : esc(rows.length <= 7 ? `${r.dowLabel} ${r.shortDate}` : r.shortDate);
    const calVal = granularity === 'monthly' ? r.calAvgPerLoggedDay : r.cal;
    const pVal = granularity === 'monthly' ? r.proteinAvgPerLoggedDay : r.protein;
    const sleepVal = granularity === 'monthly' ? r.sleepAvg : r.sleepHours;
    const stepsVal = granularity === 'monthly' ? r.stepsAvg : r.steps;
    const wMin = r.workoutMinutes ?? r.workoutMin ?? 0;
    const wCnt = r.workoutCount || 0;
    const workoutCell = wCnt || wMin
      ? `${wCnt} ครั้ง${wMin ? ` · ${wMin} น.` : ''}`
      : '—';
    const hasFin = (r.expenseTotal || 0) > 0 || (r.incomeTotal || 0) > 0;
    const net = r.netTotal ?? r.net ?? 0;
    const bodyPrimary = resolveRowValue(r, 'body', bodyKey, { granularity });
    const weightVal = granularity === 'monthly' ? (r.weightLatest ?? r.weight) : r.weight;

    const cells = [
      `<td class="p-2 font-medium text-slate-800 sticky left-0 bg-white z-10 border-r border-slate-100 whitespace-nowrap">${firstCol}</td>`,
      activeSet.has('food') ? `<td class="p-2 text-right">${calVal != null ? `${Math.round(calVal).toLocaleString()}` : '—'}</td><td class="p-2 text-right text-slate-600">${pVal != null ? round1(pVal) : '—'}</td>` : '',
      activeSet.has('sleep') ? `<td class="p-2 text-right">${sleepVal != null ? round1(sleepVal) : '—'}</td>` : '',
      activeSet.has('steps') ? `<td class="p-2 text-right">${stepsVal != null ? Math.round(stepsVal).toLocaleString() : '—'}</td>` : '',
      activeSet.has('workout') ? `<td class="p-2 text-right whitespace-nowrap">${esc(workoutCell)}</td>` : '',
      activeSet.has('finance') ? `<td class="p-2 text-right text-emerald-700">${r.incomeTotal ? `฿${Math.round(r.incomeTotal).toLocaleString()}` : '—'}</td><td class="p-2 text-right text-rose-600">${r.expenseTotal ? `฿${Math.round(r.expenseTotal).toLocaleString()}` : '—'}</td><td class="p-2 text-right font-semibold ${net >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${hasFin ? `${net >= 0 ? '+' : '-'}฿${Math.abs(Math.round(net)).toLocaleString()}` : '—'}</td>` : '',
      activeSet.has('body') ? `<td class="p-2 text-right">${bodyPrimary != null ? round1(bodyPrimary) : '—'}</td>${bodyKey !== 'weight' ? `<td class="p-2 text-right text-slate-600">${weightVal != null ? round1(weightVal) : '—'}</td>` : ''}` : ''
    ].filter(Boolean).join('');
    return `<tr class="hover:bg-slate-50/80">${cells}</tr>`;
  }).join('');

  return `${toggleBar}
    <div class="overflow-x-auto rounded-xl border border-slate-200/80">
      <table class="w-full text-left text-xs ov-compare-table">
        <thead class="bg-slate-50/80 border-b border-slate-200/80 text-slate-700">
          <tr>${headCols}</tr>
        </thead>
        <tbody class="divide-y divide-slate-100 tabular-nums">${bodyRows}</tbody>
      </table>
    </div>`;
}

export function buildMultiCategoryComparisonHtml({
  rows = [],
  granularity = 'daily',
  targets = {},
  periodLabel = 'ช่วงนี้'
} = {}) {
  const prefs = getOverviewComparePrefs();
  const palette = getChartPalette();
  const colors = getCategoryColors(palette);
  const selected = prefs.categories.filter(k => ALL_CAT_KEYS.includes(k));
  const activeCats = selected.length ? selected : ['food'];

  const catButtonsHtml = OVERVIEW_CATEGORIES.map(cat => {
    const isOn = activeCats.includes(cat.key);
    const subKey = prefs.subMetrics[cat.key] || cat.subMetrics[0].key;
    const hasData = hasCategoryData(cat.key, subKey, rows, granularity);
    const color = colors[cat.key];
    return `<button type="button" data-ov-cat="${cat.key}" aria-pressed="${isOn ? 'true' : 'false'}" class="ov-cat-btn${isOn ? ' is-on' : ''}${hasData ? '' : ' is-nodata'}" title="${hasData ? `สลับแสดง${cat.label}` : `ยังไม่มีข้อมูล${cat.label}ใน${periodLabel}`}">
      <span class="ov-cat-swatch" style="background:${color}" aria-hidden="true"></span>
      <span>${esc(cat.label)}</span>
    </button>`;
  }).join('');

  const allSelected = activeCats.length === OVERVIEW_CATEGORIES.length;
  const subSelectorsHtml = activeCats
    .map(catKey => {
      const cat = OVERVIEW_CATEGORIES.find(c => c.key === catKey);
      if (!cat || cat.subMetrics.length <= 1) return '';
      const currentSub = prefs.subMetrics[catKey] || cat.subMetrics[0].key;
      const options = cat.subMetrics.map(s => `<option value="${s.key}"${s.key === currentSub ? ' selected' : ''}>${esc(s.label)}</option>`).join('');
      return `<label class="inline-flex items-center gap-1.5 text-xs text-slate-600">
        <span>${esc(cat.label)}:</span>
        <select data-ov-sub="${catKey}" class="input ov-sub-select" aria-label="เลือกตัวชี้วัดหมวด${esc(cat.label)}">${options}</select>
      </label>`;
    })
    .filter(Boolean)
    .join('');

  const modeTabs = [
    { key: 'overlay', label: 'กราฟรวมเทียบ', icon: 'health' },
    { key: 'grid', label: 'กราฟแยกหมวด', icon: 'overview' },
    { key: 'table', label: 'ตารางเทียบ', icon: 'table' }
  ];
  const modeButtonsHtml = modeTabs.map(m => {
    const isActive = prefs.compareMode === m.key;
    return `<button type="button" data-ov-mode="${m.key}" aria-pressed="${isActive ? 'true' : 'false'}" class="tm-seg-btn whitespace-nowrap ${isActive ? 'is-active' : ''}">${iconSvg(m.icon, { size: 13 })}<span>${m.label}</span></button>`;
  }).join('');

  let bodyHtml = '';
  if (prefs.compareMode === 'table') {
    bodyHtml = renderComparisonMatrixHtml(rows, {
      categories: activeCats,
      subMetrics: prefs.subMetrics,
      granularity,
      onlyLoggedRows: prefs.onlyLoggedRows
    });
  } else if (prefs.compareMode === 'grid') {
    const cardsHtml = activeCats.map(catKey => {
      const cat = OVERVIEW_CATEGORIES.find(c => c.key === catKey);
      const subKey = prefs.subMetrics[catKey] || cat.subMetrics[0].key;
      const subMeta = getSubMeta(catKey, subKey);
      const summaryText = formatSummaryMetric(catKey, subKey, rows, granularity, targets);
      const chartSvg = renderSingleCategoryChart(rows, catKey, subKey, { granularity, targets, palette, wide: false });
      const titleSuffix = catKey === 'body' ? ` · ${subMeta.short}` : (catKey === 'food' && subKey === 'protein' ? ' · โปรตีน' : '');
      return `
        <div class="ov-mini-panel">
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <h4 class="text-sm font-bold text-slate-800 inline-flex items-center gap-1.5 min-w-0">
              <span class="ov-cat-swatch shrink-0" style="background:${colors[catKey]}" aria-hidden="true"></span>
              <span class="truncate">${esc(cat.label + titleSuffix)}</span>
            </h4>
            <span class="text-xs font-semibold text-slate-600 tabular-nums shrink-0">${esc(summaryText)}</span>
          </div>
          <div class="ov-chart-slot" data-ov-chart-slot>${chartSvg}</div>
        </div>`;
    }).join('');
    bodyHtml = `<div class="grid grid-cols-1 md:grid-cols-2 gap-4">${cardsHtml}</div>`;
  } else if (activeCats.length === 1) {
    const onlyKey = activeCats[0];
    const cat = OVERVIEW_CATEGORIES.find(c => c.key === onlyKey);
    const subKey = prefs.subMetrics[onlyKey] || cat.subMetrics[0].key;
    const summaryText = formatSummaryMetric(onlyKey, subKey, rows, granularity, targets);
    const chartSvg = renderSingleCategoryChart(rows, onlyKey, subKey, { granularity, targets, palette, wide: true });
    bodyHtml = `
      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2 text-xs text-slate-600">
          <span class="font-semibold text-slate-700">${esc(cat.label)} (${esc(getSubMeta(onlyKey, subKey).label)})</span>
          <span class="font-semibold tabular-nums">${esc(summaryText)}</span>
        </div>
        <div class="ov-chart-slot" data-ov-chart-slot>${chartSvg}</div>
      </div>`;
  } else {
    const overlaySvg = renderMultiCategoryOverlaySvg(rows, {
      categories: activeCats,
      subMetrics: prefs.subMetrics,
      granularity,
      palette
    });
    const legendItems = activeCats.map(catKey => {
      const cat = OVERVIEW_CATEGORIES.find(c => c.key === catKey);
      const subKey = prefs.subMetrics[catKey] || cat.subMetrics[0].key;
      const summaryText = formatSummaryMetric(catKey, subKey, rows, granularity, targets);
      const label = catKey === 'body' ? getSubMeta(catKey, subKey).label : cat.label;
      return `<span class="ov-legend-item"><span class="ov-cat-swatch" style="background:${colors[catKey]}" aria-hidden="true"></span><span>${esc(label)}:</span><strong class="tabular-nums text-slate-800">${esc(summaryText)}</strong></span>`;
    }).join('');
    bodyHtml = `
      <div class="space-y-2.5">
        <div class="ov-chart-slot" data-ov-chart-slot>${overlaySvg}</div>
        <div class="ov-legend-row">${legendItems}</div>
        <p class="text-[11px] text-slate-500">กราฟปรับสัดส่วนแนวตั้งของแต่ละหมวดเป็น 0–100% เพื่อเทียบจังหวะขึ้น-ลงพร้อมกัน · แตะหรือชี้บนกราฟเพื่อดูค่าจริงทุกหมวด</p>
      </div>`;
  }

  return `
    <section id="ov-compare-hub" class="card lg:col-span-3 space-y-3.5" aria-label="เปรียบเทียบข้อมูลหลายหมวดหมู่">
      <div class="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <h3 class="font-bold text-slate-800 inline-flex items-center gap-1.5">${iconSvg('overview', { size: 17, className: 'text-brand' })}<span>เปรียบเทียบหลายหมวดหมู่</span></h3>
          <p class="text-xs text-slate-500 mt-0.5">เลือกดูเทียบการกิน การนอน ก้าวเดิน ออกกำลังกาย รายรับ-จ่าย และน้ำหนัก/สัดส่วน ใน${esc(periodLabel)}</p>
        </div>
        <div class="tm-seg tm-seg--3 shrink-0" role="group" aria-label="รูปแบบการแสดงผลเปรียบเทียบ">
          ${modeButtonsHtml}
        </div>
      </div>

      <div class="ov-filter-bar">
        <div class="ov-cat-group" role="group" aria-label="เลือกหมวดหมู่ที่ต้องการเปรียบเทียบ">
          ${catButtonsHtml}
          <button type="button" data-ov-all class="ov-cat-reset-btn" aria-pressed="${allSelected ? 'true' : 'false'}">${allSelected ? 'แสดงครบ 6 หมวด' : 'เลือกทั้งหมด'}</button>
        </div>
        ${subSelectorsHtml ? `<div class="ov-sub-group">${subSelectorsHtml}</div>` : ''}
      </div>

      ${bodyHtml}
    </section>`;
}

export function bindOverviewHub(container, onRerender) {
  if (!container) return;
  container.querySelectorAll('[data-ov-chart-slot]').forEach(slot => {
    bindChartInspector(slot, { hint: 'แตะหรือชี้บนกราฟเพื่อดูค่าจริงแต่ละช่วง' });
  });

  const hub = container.querySelector('#ov-compare-hub');
  if (!hub || hub.dataset.ovBound === '1') return;
  hub.dataset.ovBound = '1';

  hub.addEventListener('click', e => {
    const catBtn = e.target.closest('[data-ov-cat]');
    if (catBtn) {
      const key = catBtn.dataset.ovCat;
      const prefs = getOverviewComparePrefs();
      const exists = prefs.categories.includes(key);
      let nextCats;
      if (exists) {
        if (prefs.categories.length <= 1) {
          toast('เลือกแสดงอย่างน้อย 1 หมวดหมู่');
          return;
        }
        nextCats = prefs.categories.filter(k => k !== key);
      } else {
        nextCats = ALL_CAT_KEYS.filter(k => prefs.categories.includes(k) || k === key);
      }
      saveOverviewComparePrefs({ ...prefs, categories: nextCats });
      if (typeof onRerender === 'function') onRerender();
      return;
    }

    const allBtn = e.target.closest('[data-ov-all]');
    if (allBtn) {
      const prefs = getOverviewComparePrefs();
      saveOverviewComparePrefs({ ...prefs, categories: [...ALL_CAT_KEYS] });
      if (typeof onRerender === 'function') onRerender();
      return;
    }

    const modeBtn = e.target.closest('[data-ov-mode]');
    if (modeBtn) {
      const nextMode = modeBtn.dataset.ovMode;
      const prefs = getOverviewComparePrefs();
      if (OVERVIEW_COMPARE_MODES.includes(nextMode) && nextMode !== prefs.compareMode) {
        saveOverviewComparePrefs({ ...prefs, compareMode: nextMode });
        if (typeof onRerender === 'function') onRerender();
      }
    }
  });

  hub.addEventListener('change', e => {
    const subSel = e.target.closest('[data-ov-sub]');
    if (subSel) {
      const catKey = subSel.dataset.ovSub;
      const prefs = getOverviewComparePrefs();
      saveOverviewComparePrefs({
        ...prefs,
        subMetrics: { ...prefs.subMetrics, [catKey]: subSel.value }
      });
      if (typeof onRerender === 'function') onRerender();
      return;
    }

    const onlyLogged = e.target.closest('[data-ov-only-logged]');
    if (onlyLogged) {
      const prefs = getOverviewComparePrefs();
      saveOverviewComparePrefs({ ...prefs, onlyLoggedRows: Boolean(onlyLogged.checked) });
      if (typeof onRerender === 'function') onRerender();
    }
  });
}
