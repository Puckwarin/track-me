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

  it('parses bare calendar day and rolls past dates to the next month', () => {
    expect(parseSmartReminder('นัดหมอวันที่ 15', [], '2026-12-31')).toMatchObject({
      title: 'นัดหมอ',
      nextDate: '2027-01-15',
      repeatMonths: null,
      rule: { kind: 'once' }
    });
    expect(parseSmartReminder('นัดหมอวันที่ 15', [], '2026-12-10')).toMatchObject({
      title: 'นัดหมอ',
      nextDate: '2026-12-15',
      rule: { kind: 'once' }
    });
  });

  it('parses end-of-month recurring phrases using dayOfMonth 31 clamping', () => {
    expect(parseSmartReminder('จ่ายค่าบัตรทุกสิ้นเดือน', [], '2026-12-31')).toMatchObject({
      title: 'จ่ายค่าบัตร',
      nextDate: '2026-12-31',
      repeatMonths: 1,
      rule: { kind: 'monthly', repeatMonths: 1, dayOfMonth: 31, summary: 'ทุกเดือน วันสิ้นเดือน' }
    });
    expect(parseSmartReminder('จ่ายค่าบัตรวันสุดท้ายของทุกเดือน', [], '2026-12-31')).toMatchObject({
      title: 'จ่ายค่าบัตร',
      nextDate: '2026-12-31',
      repeatMonths: 1,
      rule: { kind: 'monthly', repeatMonths: 1, dayOfMonth: 31, summary: 'ทุกเดือน วันสิ้นเดือน' }
    });
    expect(parseSmartReminder('จ่ายค่าบัตรสิ้นเดือนของทุก 3 เดือน', [], '2026-12-31')).toMatchObject({
      title: 'จ่ายค่าบัตร',
      nextDate: '2026-12-31',
      repeatMonths: 3,
      rule: { kind: 'monthly', repeatMonths: 3, dayOfMonth: 31, summary: 'ทุก 3 เดือน วันสิ้นเดือน' }
    });
  });

  it('warns clearly on multiple days per month and avoids silently dropping the phrase', () => {
    const res = parseSmartReminder('จ่ายค่าเน็ตทุกวันที่ 5 และ 20', [], '2026-12-31');
    expect(res.title).toBe('จ่ายค่าเน็ต');
    expect(res.nextDate).toBe('2027-01-05');
    expect(res.repeatMonths).toBe(1);
    expect(res.rule).toMatchObject({ kind: 'monthly', repeatMonths: 1, dayOfMonth: 5 });
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0]).toMatchObject({
      code: 'multi_day_of_month',
      days: [5, 20],
      chosenDay: 5,
      message: 'พบ 2 วัน (5 และ 20) สร้างแยกเป็น 2 รายการได้เลย'
    });

    const bi = parseSmartReminder('จ่ายค่าเน็ต วันที่ 20 และ 5 ของทุก 2 เดือน', [], '2026-12-31');
    expect(bi.repeatMonths).toBe(2);
    expect(bi.rule).toMatchObject({ kind: 'monthly', repeatMonths: 2, dayOfMonth: 5 });
    expect(bi.warnings[0]).toMatchObject({
      code: 'multi_day_of_month',
      days: [5, 20],
      chosenDay: 5,
      message: 'พบ 2 วัน (5 และ 20) สร้างแยกเป็น 2 รายการได้เลย'
    });
  });

  it('accepts optional "วันที่" after "ทุกเดือน" without false positives on amounts or times', () => {
    expect(parseSmartReminder('จ่ายค่าไฟ ทุกเดือน 5', [], '2026-12-31')).toMatchObject({
      title: 'จ่ายค่าไฟ',
      nextDate: '2027-01-05',
      repeatMonths: 1,
      rule: { kind: 'monthly', repeatMonths: 1, dayOfMonth: 5 }
    });
    expect(parseSmartReminder('จ่ายค่าไฟทุกเดือน 20 บาท', [], '2026-12-31').rule.dayOfMonth).toBeUndefined();
    const timed = parseSmartReminder('จ่ายค่าไฟทุกเดือน 9 โมง', [], '2026-12-31');
    expect(timed.rule.dayOfMonth).toBeUndefined();
    expect(timed.dueTime).toBe('09:00');
  });

  it('strips leftover trailing label words such as "เวลา" and "วันที่"', () => {
    expect(parseSmartReminder('จ่ายค่าโทรศัพท์ เวลา 10 โมง', [], '2026-12-31')).toMatchObject({
      title: 'จ่ายค่าโทรศัพท์',
      dueTime: '10:00'
    });
    expect(parseSmartReminder('จ่ายค่าโทรศัพท์ เวลา บ่าย 2 โมง', [], '2026-12-31')).toMatchObject({
      title: 'จ่ายค่าโทรศัพท์',
      dueTime: '14:00'
    });
    expect(parseSmartReminder('จ่ายภาษี วันที่ 15 ม.ค.', [], '2026-12-31')).toMatchObject({
      title: 'จ่ายภาษี',
      nextDate: '2027-01-15'
    });
    expect(parseSmartReminder('จ่ายค่าบัตรวันที่ 31/01/2027', [], '2026-12-31')).toMatchObject({
      title: 'จ่ายค่าบัตร',
      nextDate: '2027-01-31'
    });
  });
});
