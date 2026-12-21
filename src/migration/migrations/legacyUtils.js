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
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|\+00:00|-00:00)$/.exec(value);
  if (!match) return false;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText] = match;
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  const hour = Number(hourText), minute = Number(minuteText), second = Number(secondText);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return false;
  if (hour > 23 || minute > 59 || second > 59) return false;
  return true;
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
