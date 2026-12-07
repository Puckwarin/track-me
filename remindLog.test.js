import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findDependentReminders } from './remindLog.js';

describe('reminder dependency & deletion guards', () => {
  it('finds active same_as and weekly_except_linked reminders referencing the target by id or title', () => {
    const target = {
      id: 'rem-bath',
      col: 'pet_care_records',
      uidKey: 'pet_care_records:rem-bath',
      title: 'อาบน้ำน้องหมา',
      done: false
    };
    const items = [
      target,
      {
        id: 'rem-sheets',
        col: 'replacement_records',
        uidKey: 'replacement_records:rem-sheets',
        title: 'เปลี่ยนผ้าปู',
        done: false,
        rule: { kind: 'same_as', linkedId: 'rem-bath', linkedQuery: 'อาบน้ำน้องหมา' }
      },
      {
        id: 'rem-blanket',
        col: 'replacement_records',
        uidKey: 'replacement_records:rem-blanket',
        title: 'ซักผ้าห่ม',
        done: false,
        rule: { kind: 'weekly_except_linked', weekday: 5, linkedQuery: 'อาบน้ำน้องหมา' }
      },
      {
        id: 'rem-done',
        col: 'replacement_records',
        uidKey: 'replacement_records:rem-done',
        title: 'รายการที่เสร็จแล้ว',
        done: true,
        rule: { kind: 'same_as', linkedId: 'rem-bath', linkedQuery: 'อาบน้ำน้องหมา' }
      },
      {
        id: 'rem-other',
        col: 'replacement_records',
        uidKey: 'replacement_records:rem-other',
        title: 'จ่ายค่าเน็ต',
        done: false,
        rule: { kind: 'monthly', repeatMonths: 1 }
      }
    ];

    const deps = findDependentReminders(target, items);
    expect(deps.map(d => d.id)).toEqual(['rem-sheets', 'rem-blanket']);
  });

  it('guards linked reminder deletions with noticeDialog and keeps impact notes across modules', () => {
    const remindSrc = readFileSync(resolve(process.cwd(), 'src/remindLog.js'), 'utf8');
    expect(remindSrc).toContain('findDependentReminders(item, allItems())');
    expect(remindSrc).toContain('noticeDialog');

    const expenseSrc = readFileSync(resolve(process.cwd(), 'src/expense.js'), 'utf8');
    expect(expenseSrc).toContain('ผลกระทบ:');

    const workoutSrc = readFileSync(resolve(process.cwd(), 'src/workout.js'), 'utf8');
    expect(workoutSrc).toContain('ผลกระทบ: พบแผน/ประวัติออกกำลังกายที่เคยใช้ชื่อ');
  });
});
