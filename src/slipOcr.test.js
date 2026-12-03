import { describe, expect, it } from 'vitest';
import { parseSlipText } from './slipOcr.js';

describe('slip OCR parser', () => {
  it('extracts amount, merchant, category, and Thai Buddhist dates without invoking OCR', () => {
    const result = parseSlipText(`ธนาคาร
ยอดโอน 1,250.50 บาท
14 พ.ย. 69 09:35
ไปยัง
7-Eleven
หมายเหตุ: กาแฟ`);

    expect(result).toMatchObject({
      amount: 1250.5,
      date: '2026-11-14',
      time: '09:35',
      detectedDate: true,
      detectedTime: true,
      merchant: '7-Eleven',
      note: 'กาแฟ',
      category: 'เครื่องดื่ม/คาเฟ่'
    });
  });

  it('keeps missing amount and date information explicitly marked', () => {
    const result = parseSlipText('จ่ายเงินสำเร็จ');
    expect(result.amount).toBeNull();
    expect(result.detectedDate).toBe(false);
    expect(result.detectedTime).toBe(false);
  });

  it('extracts บันทึกช่วยจำ and recipient on K+ slips even with decomposed Thai sara am and no ไปยัง label', () => {
    const result = parseSlipText(`โอนเงินสำเร็จ K+
29 พ.ย. 69 20:30 น.
น.ส. ภัควรินทร์ ม
ธ.กสิกรไทย
xxx-x-x9128-x
บจก. ชัยมงคลเจริญ68
ธ.กสิกรไทย
xxx-x-x0592-x
จำนวน: 4,800.00 บาท
ค่าธรรมเนียม: 0.00 บาท
บันทึกช่วยจํา: หิ้วปิ่นโต`);

    expect(result).toMatchObject({
      amount: 4800,
      date: '2026-11-29',
      time: '20:30',
      merchant: 'บจก. ชัยมงคลเจริญ68',
      note: 'หิ้วปิ่นโต',
      category: 'อาหาร'
    });
  });

  it('strips Kept by krungsri watermarks and parses space-separated บันทึกช่วยจำ', () => {
    const result = parseSlipText(`Kept by krungsri ทำรายการสำเร็จ
21 พ.ย. 2569 - 20:39 Kept by krungsri
จาก Puckwarin Mongkolat...
0XX-7-XXX29-4 Kept
ไปยัง MRS TUNNICHA MONG... Kept by krungsri
XXX-XXX-0078
จำนวน 300.00 บาท
ค่าธรรมเนียม 0.00 บาท
บันทึกช่วยจำ   กิน
Kept by krungsri`);

    expect(result).toMatchObject({
      amount: 300,
      date: '2026-11-21',
      time: '20:39',
      merchant: 'MRS TUNNICHA MONG...',
      note: 'กิน',
      category: 'อาหาร'
    });
  });

  it('extracts plural English Notes/Remarks fields and prioritizes explicit note labels over generic headers', () => {
    const receipt = parseSlipText(`รายละเอียดการทำรายการ
To: Acme Minimart
Amount: 185.00 THB
Date: 02 Dec 2026 12:15
Notes: Lunch & noodle soup`);

    expect(receipt).toMatchObject({
      amount: 185,
      date: '2026-12-02',
      time: '12:15',
      merchant: 'Acme Minimart',
      note: 'Lunch & noodle soup',
      category: 'อาหาร'
    });

    const drinkReceipt = parseSlipText(`รายละเอียดการโอน
ไปยัง Cafe Co.
จำนวน 95.00 บาท
Remarks: Iced Latte`);
    expect(drinkReceipt.note).toBe('Iced Latte');
    expect(drinkReceipt.category).toBe('เครื่องดื่ม/คาเฟ่');
  });
});
