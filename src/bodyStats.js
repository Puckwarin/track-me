export const BODY_MEASUREMENT_KEYS = ['weight', 'bust', 'waist', 'hip', 'arm', 'thigh'];

export const resolvedSleepHours = r => (typeof r?.sleepHours === 'number'
  ? r.sleepHours
  : (typeof r?.sleepMinutes === 'number' ? Math.round((r.sleepMinutes / 60) * 100) / 100 : null));

export const sortBodyDesc = items => (items || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));

export function bodyLatest(items) {
  const desc = sortBodyDesc(items);
  const out = {};
  BODY_MEASUREMENT_KEYS.forEach(k => {
    const f = desc.find(i => typeof i?.[k] === 'number');
    if (f) out[k] = { v: f[k], d: f.date };
  });
  const sRec = desc.find(i => resolvedSleepHours(i) !== null);
  if (sRec) out.sleepHours = { v: resolvedSleepHours(sRec), d: sRec.date };
  const stepRec = desc.find(i => typeof i?.steps === 'number');
  if (stepRec) out.steps = { v: stepRec.steps, d: stepRec.date };
  return out;
}

/**
 * Computes per-metric deltas against the previous chronological record that actually
 * recorded that metric. Unrecorded values (null/undefined) are never treated as 0.
 */
export function computeBodyRowDeltas(descRows = []) {
  const rows = Array.isArray(descRows) ? descRows : [];
  return rows.map((r, idx) => {
    const deltas = {};
    for (const key of BODY_MEASUREMENT_KEYS) {
      if (typeof r?.[key] !== 'number' || !Number.isFinite(r[key])) {
        deltas[key] = null;
        continue;
      }
      const prev = rows.slice(idx + 1).find(x => typeof x?.[key] === 'number' && Number.isFinite(x[key]));
      if (!prev) {
        deltas[key] = null;
        continue;
      }
      deltas[key] = Math.round((r[key] - prev[key]) * 10) / 10;
    }
    return {
      r,
      deltas,
      deltaVal: deltas.weight !== null && deltas.weight !== 0 ? deltas.weight : null
    };
  });
}
