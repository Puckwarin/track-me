import { describe, expect, it } from 'vitest';
import { parseSmartReminder, resolveRuleNextDate } from './reminderParser.js';
import { SANITIZERS } from './schema.js';

describe('monthly reminders on a calendar day', () => {
  it.each([
    ['จ่ายค่าเน็ตทุกวันที่ 31 เตือนล่วงหน้า 3 วัน', 'จ่ายค่าเน็ต', 31, 1, '2026-12-31'],
    ['จ่ายค่าเช่าทุกวันที่ 5', 'จ่ายค่าเช่า', 5, 1, '2027-01-05'],
    ['ทุกเดือนวันที่ 5 จ่ายค่าไฟ', 'จ่ายค่าไฟ', 5, 1, '2027-01-05'],
    ['จ่ายค่าน้ำ วันที่ ๑๐ ของทุกเดือน', null, 10, 1, '2027-01-10'],
    ['จ่ายค่าส่วนกลาง ทุก 3 เดือน วันที่ 15', 'จ่ายค่าส่วนกลาง', 15, 3, '2027-01-15']
  ])('%s', (text, title, dayOfMonth, repeatMonths, nextDate) => {
    const result = parseSmartReminder(text, [], '2026-12-31');
    expect(result).toMatchObject({ nextDate, repeatMonths, intervalDays: null, rule: { kind: 'monthly', dayOfMonth, repeatMonths } });
    if (title) expect(result.title).toBe(title);
  });

  it('keeps the daily and weekly meanings', () => {
    expect(parseSmartReminder('กินยาทุกวัน', [], '2026-12-31').intervalDays).toBe(1);
    expect(parseSmartReminder('ตัดเล็บแมวทุกวันเสาร์', [], '2026-12-31').intervalDays).toBe(7);
  });

  it('clamps to short months without losing the chosen day', () => {
    const rule = { kind: 'monthly', repeatMonths: 1, dayOfMonth: 31 };
    expect(resolveRuleNextDate(rule, [], '2027-01-31', false)).toBe('2027-02-28');
    expect(resolveRuleNextDate(rule, [], '2027-02-28', false)).toBe('2027-03-31');
    expect(resolveRuleNextDate(rule, [], '2027-02-01', false)).toBe('2027-02-28');
  });

  it('keeps dayOfMonth when a record is normalized for saving', () => {
    const saved = SANITIZERS.pet_care_records({ date: '2026-12-31', type: 'x', rule: { kind: 'monthly', repeatMonths: 1, dayOfMonth: 5 } });
    expect(saved.rule.dayOfMonth).toBe(5);
  });
});
