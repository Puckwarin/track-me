import { describe, expect, it } from 'vitest';
import { getHiwpintoWeekRange, parseHiwpintoExport } from './hiwpinto.js';

describe('Hiwpinto rice calculation', () => {
  it('adds only the Riceberry amount not already estimated in restaurant carbs', () => {
    const result = parseHiwpintoExport({
      source: 'hiwpinto',
      days: [{
        date: '2026-11-23',
        items: [{
          name: 'เมนูทดลอง (ข้าวไรซ์เบอร์รี่)',
          nutrition: { calories: 230, protein: 20, carbs: 33, fat: 3 }
        }]
      }]
    }, new Date(2026, 10, 22));

    const [entry] = result.entries;
    expect(entry).toMatchObject({
      includedRice: true,
      calories: 271,
      protein: 20.9,
      carbs: 41.4,
      fat: 3.3
    });
    expect(entry.record.hiwpinto).toMatchObject({
      shopCalories: 230,
      shopProtein: 20,
      shopCarbs: 33,
      shopFat: 3,
      riceProfile: 'riceberry',
      riceGrams: 180
    });
    expect(entry.record.hiwpinto).not.toHaveProperty('baseRiceGrams');
    expect(entry.record.hiwpinto).not.toHaveProperty('originalRiceGrams');
    expect(entry.warning).toContain('ซอส ผัก');
  });

  it('preserves restaurant nutrition without NaN when reported carbs are zero', () => {
    const result = parseHiwpintoExport({
      source: 'hiwpinto',
      days: [{
        date: '2026-11-23',
        items: [{
          name: 'เมนูทดลอง (ข้าวกล้อง)',
          nutrition: { calories: 200, protein: 10, carbs: 0, fat: 5 }
        }]
      }]
    }, new Date(2026, 10, 22));

    const [entry] = result.entries;
    expect(entry.record).toMatchObject({ calories: 200, protein: 10, carbs: 0, fat: 5 });
    expect(entry.warning).toContain('ประมาณน้ำหนักข้าวไม่ได้');
  });
});

describe('Hiwpinto week range selection', () => {
  // Reference day: Wednesday 2026-11-18
  // prev = 2026-11-09..2026-11-15, current = 2026-11-16..2026-11-22, next = 2026-11-23..2026-11-29
  const wednesday = new Date(2026, 10, 18);
  const samplePayload = {
    source: 'hiwpinto',
    days: [
      { date: '2026-11-08', items: [{ name: 'เก่าเกิน 2 สัปดาห์', nutrition: { calories: 300, protein: 20, carbs: 30, fat: 10 } }] },
      { date: '2026-11-10', items: [{ name: 'เมนูสัปดาห์ก่อน', nutrition: { calories: 320, protein: 24, carbs: 32, fat: 8 } }] },
      { dateText: '18 พ.ย. 2569', items: [{ name: 'เมนูสัปดาห์ปัจจุบัน', nutrition: { calories: 350, protein: 28, carbs: 35, fat: 9 } }] },
      { date: '2026-11-25', items: [{ name: 'เมนูสัปดาห์หน้า', nutrition: { calories: 380, protein: 30, carbs: 40, fat: 10 } }] },
      { date: '2026-12-01', items: [{ name: 'ไกลเกินหน้าต่าง', nutrition: { calories: 400, protein: 30, carbs: 45, fat: 10 } }] }
    ]
  };

  it('computes Monday-Sunday boundaries for prev, current, next, and auto modes', () => {
    expect(getHiwpintoWeekRange('prev', wednesday)).toEqual({ week: 'prev', start: '2026-11-09', end: '2026-11-15' });
    expect(getHiwpintoWeekRange('current', wednesday)).toEqual({ week: 'current', start: '2026-11-16', end: '2026-11-22' });
    expect(getHiwpintoWeekRange('next', wednesday)).toEqual({ week: 'next', start: '2026-11-23', end: '2026-11-29' });
    expect(getHiwpintoWeekRange('auto', wednesday)).toEqual({ week: 'auto', start: '2026-11-09', end: '2026-11-29' });
  });

  it('reads previous, current, and next week items in default auto mode and rejects dates outside the 3-week window', () => {
    const res = parseHiwpintoExport(samplePayload, wednesday);
    expect(res.entries.map(e => [e.name, e.date, e.week])).toEqual([
      ['เมนูสัปดาห์ก่อน', '2026-11-10', 'prev'],
      ['เมนูสัปดาห์ปัจจุบัน', '2026-11-18', 'current'],
      ['เมนูสัปดาห์หน้า', '2026-11-25', 'next']
    ]);
    expect(res.matchedStart).toBe('2026-11-10');
    expect(res.matchedEnd).toBe('2026-11-25');
    expect(res.matchedWeeks).toEqual(['prev', 'current', 'next']);
  });

  it('filters strictly when prev, current, or next week is selected explicitly', () => {
    expect(parseHiwpintoExport(samplePayload, wednesday, { week: 'prev' }).entries.map(e => e.name)).toEqual(['เมนูสัปดาห์ก่อน']);
    expect(parseHiwpintoExport(samplePayload, wednesday, { week: 'current' }).entries.map(e => e.name)).toEqual(['เมนูสัปดาห์ปัจจุบัน']);
    expect(parseHiwpintoExport(samplePayload, wednesday, { week: 'next' }).entries.map(e => e.name)).toEqual(['เมนูสัปดาห์หน้า']);
  });

  it('includes exact Monday and Sunday boundaries and crosses month/year boundaries cleanly', () => {
    // 2026-12-30 is Wednesday -> prev: 2026-12-21..27, current: 2026-12-28..2027-01-03, next: 2027-01-04..2027-01-10
    const yearEndWed = new Date(2026, 11, 30);
    expect(getHiwpintoWeekRange('current', yearEndWed)).toEqual({ week: 'current', start: '2026-12-28', end: '2027-01-03' });
    expect(getHiwpintoWeekRange('unknown_mode', wednesday)).toEqual({ week: 'auto', start: '2026-11-09', end: '2026-11-29' });

    const boundaryPayload = {
      source: 'hiwpinto',
      days: [
        { date: '2026-11-16', items: [{ name: 'จันทร์พอดี', nutrition: { calories: 300, protein: 20, carbs: 30, fat: 10 } }] },
        { date: '2026-11-22', items: [{ name: 'อาทิตย์พอดี', nutrition: { calories: 310, protein: 21, carbs: 31, fat: 10 } }] }
      ]
    };
    expect(parseHiwpintoExport(boundaryPayload, wednesday, { week: 'current' }).entries.map(e => e.name)).toEqual([
      'จันทร์พอดี',
      'อาทิตย์พอดี'
    ]);
  });

  it('rejects impossible calendar dates, Thai overflow dates (30 ก.พ.), trailing junk, and null/empty formats', () => {
    const febRef = new Date(2026, 1, 25); // 2026-02-25 -> auto window 2026-02-16..2026-03-08
    const invalidDaysPayload = {
      source: 'hiwpinto',
      days: [
        { date: '2026-02-30', items: [{ name: 'กุมภาพันธ์ 30 ISO', nutrition: { calories: 300, protein: 20, carbs: 30, fat: 10 } }] },
        { dateText: '30 ก.พ. 2569', items: [{ name: 'กุมภาพันธ์ 30 ไทย', nutrition: { calories: 300, protein: 20, carbs: 30, fat: 10 } }] },
        { date: '2026-02-25x', items: [{ name: 'ต่อท้ายผิดรูป', nutrition: { calories: 300, protein: 20, carbs: 30, fat: 10 } }] },
        { date: '', dateText: 'bad date', items: [{ name: 'ข้อความผิดรูป', nutrition: { calories: 300, protein: 20, carbs: 30, fat: 10 } }] },
        { date: null, dateText: null, items: [{ name: 'ว่างเปล่า', nutrition: { calories: 300, protein: 20, carbs: 30, fat: 10 } }] },
        { date: '2026-02-25', items: [{ name: 'วันที่ถูกต้อง', nutrition: { calories: 340, protein: 25, carbs: 34, fat: 9 } }] }
      ]
    };
    const res = parseHiwpintoExport(invalidDaysPayload, febRef, { week: 'auto' });
    expect(res.entries.map(e => e.name)).toEqual(['วันที่ถูกต้อง']);
    expect(res.matchedStart).toBe('2026-02-25');
    expect(res.matchedEnd).toBe('2026-02-25');

    expect(() => parseHiwpintoExport(null)).toThrow();
    expect(() => parseHiwpintoExport({ source: 'other', days: [] })).toThrow();
  });
});


