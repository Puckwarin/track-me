export function calendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

export function fail(code) {
  const error = new Error(code);
  error.code = code;
  throw error;
}

export function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return false;
  return !Number.isNaN(Date.parse(value));
}

export function preservedLegacyFields(record, knownFields) {
  const known = new Set(knownFields);
  return Object.fromEntries(Object.entries(record).filter(([key]) => !known.has(key)));
}

export function withLegacyFields(output, record, knownFields) {
  const legacyFields = preservedLegacyFields(record, knownFields);
  if (Object.keys(legacyFields).length) output.legacyFields = legacyFields;
  return output;
}
