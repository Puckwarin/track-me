import { describe, expect, it } from 'vitest';
import {
  computeContentBoundsFromRgba,
  computeEmvCoCrc16,
  enhanceSlipImageData,
  parseEmvCoQrPayload,
  parseSlipText
} from './slipOcr.js';

describe('slip OCR parser & preprocessing', () => {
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

  it('keeps missing amount and date information explicitly marked without fabrication', () => {
    const result = parseSlipText('จ่ายเงินสำเร็จ');
    expect(result.amount).toBeNull();
    expect(result.detectedDate).toBe(false);
    expect(result.detectedTime).toBe(false);
    expect(result.merchant).toBe('');
    expect(result.transactionRef).toBe('');
  });

  it('extracts bank, sender, recipient, fee, ref, and note on K+ slips with decomposed Thai sara am', () => {
    const result = parseSlipText(`โอนเงินสำเร็จ K+
29 พ.ย. 69 20:30 น.
น.ส. ภัควรินทร์ ม
ธ.กสิกรไทย
xxx-x-x9128-x
บจก. ชัยมงคลเจริญ68
ธ.กสิกรไทย
xxx-x-x0592-x
เลขที่รายการ: 016333203044BPM00123
จำนวน: 4,800.00 บาท
ค่าธรรมเนียม: 15.00 บาท
บันทึกช่วยจํา: หิ้วปิ่นโต`);

    expect(result).toMatchObject({
      amount: 4800,
      fee: 15,
      bank: 'ธ.กสิกรไทย (KBank)',
      sender: 'น.ส. ภัควรินทร์ ม',
      senderBank: 'ธ.กสิกรไทย (KBank)',
      recipient: 'บจก. ชัยมงคลเจริญ68',
      recipientBank: 'ธ.กสิกรไทย (KBank)',
      transactionRef: '016333203044BPM00123',
      date: '2026-11-29',
      time: '20:30',
      merchant: 'บจก. ชัยมงคลเจริญ68',
      note: 'หิ้วปิ่นโต',
      category: 'อาหาร'
    });
  });

  it('strips Kept by krungsri watermarks and parses space-separated บันทึกช่วยจำ and sender/recipient', () => {
    const result = parseSlipText(`Kept by krungsri ทำรายการสำเร็จ
21 พ.ย. 2569 - 20:39 Kept by krungsri
จาก Puckwarin Mongkolat...
0XX-7-XXX29-4 Kept
ไปยัง MRS TUNNICHA MONG... Kept by krungsri
XXX-XXX-0078
รหัสอ้างอิง: REF202611218899
จำนวน 300.00 บาท
ค่าธรรมเนียม 0.00 บาท
บันทึกช่วยจำ   กิน
Kept by krungsri`);

    expect(result).toMatchObject({
      amount: 300,
      fee: 0,
      bank: 'ธ.กรุงศรี (Krungsri)',
      sender: 'Puckwarin Mongkolat...',
      recipient: 'MRS TUNNICHA MONG...',
      transactionRef: 'REF202611218899',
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
Date: 02 Dec 2026 02:15 PM
Notes: Lunch & noodle soup`);

    expect(receipt).toMatchObject({
      amount: 185,
      date: '2026-12-02',
      time: '14:15',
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

  it('repairs noisy OCR digits in amount/time and prioritizes transaction date over due dates', () => {
    const noisy = parseSlipText(`SCB EASY โอนเงินสำเร็จ
วันที่ทำรายการ 05 ธ.ค. 2569 O9:35 น.
วันครบกำหนดชำระ 15/12/2026
จาก: คุณทดสอบ
ไปยัง: การไฟฟ้านครหลวง
ค่าธรรมเนียม 10.00 บาท
จำนวนเงิน 1,25O.5O บาท`);

    expect(noisy.amount).toBe(1250.5);
    expect(noisy.fee).toBe(10);
    expect(noisy.date).toBe('2026-12-05');
    expect(noisy.time).toBe('09:35');
    expect(noisy.bank).toBe('ธ.ไทยพาณิชย์ (SCB)');
  });

  it('parses EMVCo PromptPay QR TLV payloads with CRC-16 validation and cross-validates extracted amounts safely', () => {
    const body = '00020101021229370016A0000006770101110113006681234567853037645406345.505802TH5911Coffee Haus62140510INV20260016304';
    const payload = body + computeEmvCoCrc16(body);
    const qr = parseEmvCoQrPayload(payload);
    expect(qr).toEqual({
      valid: true,
      amount: 345.5,
      merchant: 'Coffee Haus',
      ref: 'INV2026001',
      currency: '764',
      crcValid: true,
      invalidReason: ''
    });
    expect(parseEmvCoQrPayload(`${body}0000`)).toMatchObject({ valid: false, crcValid: false, invalidReason: 'crc_mismatch' });
    expect(parseEmvCoQrPayload('https://example.com/verify?id=123').valid).toBe(false);

    const matched = parseSlipText('รายการสินค้า 100.00\nรวมทั้งสิ้น 345.50 บาท\n10 ธ.ค. 2569 11:20', { qr });
    expect(matched.amount).toBe(345.5);
    expect(matched.qrMatched).toBe(true);
    expect(matched.confidence.amount).toBe('high');
    expect(matched.transactionRef).toBe('INV2026001');

    const mismatched = parseSlipText('จำนวนเงิน 400.00 บาท\n10 ธ.ค. 2569 11:20', { qr });
    expect(mismatched.amount).toBe(400);
    expect(mismatched.qrMatched).toBe(false);
    expect(mismatched.qrMismatch).toBe(true);
    // CRITICAL: Conflicting QR amount MUST downgrade confidence and flag needsReview
    expect(mismatched.confidence.amount).toBe('low');
    expect(mismatched.confidence.overall).toBe('low');
    expect(mismatched.needsReview).toBe(true);
    expect(mismatched.reviewReasons).toContain('amount_qr_mismatch');
    expect(mismatched.warnings.some(w => w.includes('ไม่ตรงกับยอดใน QR'))).toBe(true);
  });

  it('crops uniform screenshot margins, inverts dark-mode slips, and suppresses high-key watermarks', () => {
    const w = 100;
    const h = 100;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        const inContent = x >= 20 && x <= 80 && y >= 25 && y <= 75;
        const v = inContent ? ((x + y) % 5 === 0 ? 40 : 250) : 12; // Dark letterbox frame
        rgba[i] = v;
        rgba[i + 1] = v;
        rgba[i + 2] = v;
        rgba[i + 3] = 255;
      }
    }
    const bounds = computeContentBoundsFromRgba(rgba, w, h);
    expect(bounds.x).toBeGreaterThanOrEqual(16);
    expect(bounds.y).toBeGreaterThanOrEqual(20);
    expect(bounds.width).toBeLessThan(70);
    expect(bounds.height).toBeLessThan(60);

    // Dark-mode buffer (white text luminance 240 on dark background luminance 20)
    const darkData = new Uint8ClampedArray(w * h * 4);
    for (let p = 0; p < w * h; p += 1) {
      const isGlyph = p % 17 === 0;
      const v = isGlyph ? 245 : 18;
      darkData[p * 4] = v;
      darkData[p * 4 + 1] = v;
      darkData[p * 4 + 2] = v;
      darkData[p * 4 + 3] = 255;
    }
    const stats = enhanceSlipImageData({ data: darkData, width: w, height: h });
    expect(stats.inverted).toBe(true);
    // Inverted background becomes clean white paper (255), text stroke becomes dark (0)
    expect(darkData[4]).toBe(255);
    expect(darkData[0]).toBeLessThan(30);
  });

  it('parses noisy Kept by Krungsri / LINE MAN OCR text cleanly without QR gibberish or truncated parentheses', () => {
    const noisyKept = parseSlipText(`Kept ทำรายการสำเร็จ
1ออ! เลขอ้างอิง:
PEE MIR000000000000000000123
30 ธ.ค. 2569 - 11:28
จาก dD Sample Sender Name...
Krungsri
0OXX-1-XXX00-1
ไปยัง ๐ LINE MAN (QR by ttb)
= 0OXX-2-XXX00-9-00001
เลขอ้างอิง 1
TESTREF1ABC000000P0
เลขอ้างอิง 2
261230000000000AA000
จำนวน 111.00 บาท
ค่าธรรมเนียม 0.00 บาท
บันทึกช่วยจำ food
[ต35ะร:โต]
Elis]Tq โ[เซศร
a.
สแกนเพื่อตรวจสอบ`);

    expect(noisyKept).toMatchObject({
      amount: 111,
      fee: 0,
      transactionRef: 'MIR000000000000000000123',
      bank: 'ธ.กรุงศรี (Krungsri)',
      sender: 'Sample Sender Name...',
      senderBank: 'ธ.กรุงศรี (Krungsri)',
      senderAccount: '0XX-1-XXX00-1',
      recipient: 'LINE MAN (QR by ttb)',
      recipientBank: 'ทีทีบี (ttb)',
      recipientAccount: '0XX-2-XXX00-9-00001',
      merchant: 'LINE MAN (QR by ttb)',
      date: '2026-12-30',
      time: '11:28',
      detectedDate: true,
      detectedTime: true,
      note: 'food',
      category: 'อาหาร',
      warnings: []
    });
    expect(noisyKept.confidence).toMatchObject({
      overall: 'high',
      amount: 'high',
      date: 'high',
      time: 'high',
      merchant: 'high',
      category: 'high',
      note: 'high',
      transactionRef: 'high'
    });
  });

  it('suppresses light-paper high-key watermarks without sharpening dark antialiased strokes', () => {
    const w = 40;
    const h = 40;
    const lightData = new Uint8ClampedArray(w * h * 4);
    for (let p = 0; p < w * h; p += 1) {
      // Mix: 5% dark text (20), 10% watermark (228), rest white (255)
      const mod = p % 20;
      const v = mod === 0 ? 20 : (mod <= 2 ? 228 : 255);
      lightData[p * 4] = v;
      lightData[p * 4 + 1] = v;
      lightData[p * 4 + 2] = v;
      lightData[p * 4 + 3] = 255;
    }
    const stats = enhanceSlipImageData({ data: lightData, width: w, height: h });
    expect(stats.inverted).toBe(false);
    // Dark text stays crisp (~23), watermark (228 >= 208) becomes pure white (255)
    expect(lightData[0]).toBeLessThan(35);
    expect(lightData[4]).toBe(255);
    expect(lightData[12]).toBe(255);
  });

  it('ignores receipt subtotal/discount/change/cash and continuation numbers after fee labels', () => {
    const receipt = parseSlipText(`ร้านอาหารตัวอย่าง (Synthetic)
วันที่ 18 ธ.ค. 2569 19:40
ค่าธรรมเนียม
0.00
ส่วนลด 20.00
รวมเป็นเงิน 270.00
รวมทั้งสิ้น 250.00 บาท
รับเงินสด 500.00
เงินทอน
250.00
ไปยัง Sample Bistro`);
    expect(receipt.amount).toBe(250);
    expect(receipt.date).toBe('2026-12-18');
    expect(receipt.merchant).toBe('Sample Bistro');
    expect(receipt.confidence.amount).toBe('high');
  });

  it('detects overexposed/washed-out and blurry images and gates confidence to needsReview', () => {
    const w = 48;
    const h = 48;
    // Overexposed buffer: background 252, faint text 180
    const bright = new Uint8ClampedArray(w * h * 4);
    for (let p = 0; p < w * h; p += 1) {
      const v = p % 15 === 0 ? 180 : 252;
      bright[p * 4] = v; bright[p * 4 + 1] = v; bright[p * 4 + 2] = v; bright[p * 4 + 3] = 255;
    }
    const brightStats = enhanceSlipImageData({ data: bright, width: w, height: h });
    expect(brightStats.isOverexposed).toBe(true);
    expect(bright[0]).toBeLessThan(120); // faint ink darkened for OCR

    const parsedBlurry = parseSlipText(`ไปยัง Test Cafe\n10 ธ.ค. 2569 09:00\nจำนวนเงิน 120.00 บาท`, {
      imageQuality: { isBlurry: true, isOverexposed: false, lowContrast: false }
    });
    expect(parsedBlurry.confidence.overall).toBe('low');
    expect(parsedBlurry.needsReview).toBe(true);
    expect(parsedBlurry.reviewReasons).toContain('image_blurry');

    const badBody = '00020101021253037645406120.005802TH5909Test Cafe6304';
    const corruptQr = parseEmvCoQrPayload(`${badBody}FFFF`);
    expect(corruptQr.valid).toBe(false);
    const parsedCorrupt = parseSlipText('ไปยัง Test Cafe\n10 ธ.ค. 2569 09:00\nจำนวนเงิน 120.00 บาท', { qr: corruptQr });
    expect(parsedCorrupt.qrMatched).toBe(false);
    expect(parsedCorrupt.needsReview).toBe(true);
    expect(parsedCorrupt.reviewReasons).toContain('qr_crc_invalid');
  });

  it('evaluates synthetic E2E OCR accuracy corpus with 0% false-acceptance on conflicting/degraded slips', () => {
    const validQrBody = '00020101021253037645406220.005802TH5913Sample Bakery62140510SYNTHREF016304';
    const validQr = parseEmvCoQrPayload(validQrBody + computeEmvCoCrc16(validQrBody));

    const corpus = [
      {
        name: 'clean-kbank-synthetic',
        text: 'โอนเงินสำเร็จ K+\n05 ธ.ค. 69 08:15\nจาก Sample User A\nธ.กสิกรไทย\nxxx-x-x0001-x\nไปยัง Sample Mart\nธ.กสิกรไทย\nxxx-x-x0002-x\nเลขที่รายการ: SYNTH202612050001\nจำนวนเงิน 450.00 บาท\nค่าธรรมเนียม 0.00 บาท\nบันทึกช่วยจำ ซื้อของ',
        expected: { amount: 450, date: '2026-12-05', merchant: 'Sample Mart', ref: 'SYNTH202612050001' },
        mustReview: false
      },
      {
        name: 'qr-matched-synthetic',
        text: 'ไปยัง Sample Bakery\n06 ธ.ค. 2569 10:30\nจำนวนเงิน 220.00 บาท\nเลขที่อ้างอิง: SYNTHREF01',
        options: { qr: validQr },
        expected: { amount: 220, date: '2026-12-06', merchant: 'Sample Bakery', ref: 'SYNTHREF01' },
        mustReview: false
      },
      {
        name: 'qr-amount-conflict-synthetic',
        text: 'ไปยัง Sample Bakery\n06 ธ.ค. 2569 10:30\nจำนวนเงิน 290.00 บาท\nเลขที่อ้างอิง: SYNTHREF01',
        options: { qr: validQr },
        expected: { amount: 290, date: '2026-12-06', merchant: 'Sample Bakery', ref: 'SYNTHREF01' },
        mustReview: true
      },
      {
        name: 'qr-ref-conflict-synthetic',
        text: 'ไปยัง Sample Bakery\n06 ธ.ค. 2569 10:30\nจำนวนเงิน 220.00 บาท\nเลขที่อ้างอิง: OTHERREF99',
        options: { qr: validQr },
        expected: { amount: 220, date: '2026-12-06', merchant: 'Sample Bakery', ref: 'OTHERREF99' },
        mustReview: true
      },
      {
        name: 'missing-amount-date-synthetic',
        text: 'ทำรายการสำเร็จ',
        expected: { amount: null, date: null, merchant: '', ref: '' },
        mustReview: true
      },
      {
        name: 'overexposed-receipt-synthetic',
        text: 'ไปยัง Sample Pharmacy\n07 ธ.ค. 2569 15:20\nรวมทั้งสิ้น 315.50 บาท\nเงินทอน 184.50',
        options: { imageQuality: { isOverexposed: true, isBlurry: false, lowContrast: false } },
        expected: { amount: 315.5, date: '2026-12-07', merchant: 'Sample Pharmacy', ref: '' },
        mustReview: true
      }
    ];

    let exactFields = 0;
    let totalFields = 0;
    let falseAccepts = 0;
    for (const c of corpus) {
      const res = parseSlipText(c.text, c.options);
      const checks = [
        res.amount === c.expected.amount,
        (res.detectedDate ? res.date : null) === c.expected.date,
        res.merchant === c.expected.merchant,
        res.transactionRef === c.expected.ref
      ];
      exactFields += checks.filter(Boolean).length;
      totalFields += checks.length;
      if (c.mustReview && !res.needsReview) falseAccepts += 1;
      if (!c.mustReview && res.needsReview) {
        throw new Error(`Unexpected review flag on clean fixture: ${c.name} (${res.reviewReasons.join(',')})`);
      }
    }
    expect(exactFields / totalFields).toBe(1);
    expect(falseAccepts).toBe(0);
  });

  it('never uses due/expiry dates as transaction dates when fallback scanning finds no primary date', () => {
    const dueOnly = parseSlipText('ชำระบิลสำเร็จ\nจำนวนเงิน 1,250.00 บาท\nวันครบกำหนดชำระ 15/12/2026');
    expect(dueOnly.detectedDate).toBe(false);
    expect(dueOnly.confidence.date).toBe('none');
    expect(dueOnly.date).not.toBe('2026-12-15');

    const wrappedDue = parseSlipText('ชำระบิลสำเร็จ\nจำนวนเงิน 500.00 บาท\nวันครบกำหนดชำระ\n15/12/2026');
    expect(wrappedDue.detectedDate).toBe(false);
    expect(wrappedDue.confidence.date).toBe('none');

    const expiryOnly = parseSlipText('บัตรสมาชิก\nยอดชำระ 399.00 บาท\nDue date: 20/12/2026\nExpiry: 31/12/2027');
    expect(expiryOnly.detectedDate).toBe(false);
    expect(expiryOnly.confidence.date).toBe('none');

    // A real transaction date on a non-due line right after a complete due-date line is still detected
    const realAfterDue = parseSlipText('วันครบกำหนดชำระ 15/12/2026\n12/12/2026\nจำนวนเงิน 100.00 บาท');
    expect(realAfterDue.detectedDate).toBe(true);
    expect(realAfterDue.date).toBe('2026-12-12');
  });
});
