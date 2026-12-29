// อ่านสลิปโอนเงินและใบเสร็จด้วย tesseract.js (tha+eng) ในเครื่องผู้ใช้เท่านั้น
// Strict Privacy: ไม่ส่ง/ไม่อัปโหลด/ไม่บันทึกรูปภาพลง Firebase หรือที่ใดทั้งสิ้น และล้างไฟล์ออกจากหน่วยความจำทันทีหลังอ่านเสร็จ
import { localDateStr } from './util.js';
import { guessExpenseCategory, normalizeThaiText } from './expenseLogic.js';

export { guessExpenseCategory };

const SHARE_CACHE = 'trackme-share-tmp';
const SHARE_KEY = '/__pending-shared-slip__';

const TH_MONTHS = {
  'ม.ค.': 1, 'มกราคม': 1, 'มค': 1,
  'ก.พ.': 2, 'กุมภาพันธ์': 2, 'กพ': 2,
  'มี.ค.': 3, 'มีนาคม': 3, 'มีค': 3,
  'เม.ย.': 4, 'เมษายน': 4, 'เมย': 4,
  'พ.ค.': 5, 'พฤษภาคม': 5, 'พค': 5,
  'มิ.ย.': 6, 'มิถุนายน': 6, 'มิย': 6,
  'ก.ค.': 7, 'กรกฎาคม': 7, 'กค': 7,
  'ส.ค.': 8, 'สิงหาคม': 8, 'สค': 8,
  'ก.ย.': 9, 'กันยายน': 9, 'กย': 9,
  'ต.ค.': 10, 'ตุลาคม': 10, 'ตค': 10,
  'พ.ย.': 11, 'พฤศจิกายน': 11, 'พย': 11,
  'ธ.ค.': 12, 'ธันวาคม': 12, 'ธค': 12
};

const EN_MONTHS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12
};

export async function consumePendingSharedSlip() {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(SHARE_CACHE);
    const match = await cache.match(SHARE_KEY);
    if (!match) {
      await caches.delete(SHARE_CACHE).catch(() => {});
      return null;
    }
    const blob = await match.blob();
    const rawName = match.headers.get('X-Share-Filename');
    const name = rawName ? decodeURIComponent(rawName) : 'shared-slip.jpg';
    // ล้างแคชภาพทันทีก่อนส่งไปอ่าน OCR เพื่อไม่ให้ค้างในเครื่อง
    await cache.delete(SHARE_KEY);
    await caches.delete(SHARE_CACHE).catch(() => {});
    if (!blob || !blob.size) return null;
    return new File([blob], name, { type: blob.type || 'image/jpeg' });
  } catch (e) {
    return null;
  }
}

async function prepareSlipCanvas(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const maxDim = 1500;
    const minDim = 900;
    const largest = Math.max(bitmap.width, bitmap.height) || 1;
    let scale = 1;
    if (largest > maxDim) scale = maxDim / largest;
    else if (largest < minDim) scale = Math.min(2, minDim / largest);

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.filter = 'grayscale(1) contrast(1.18)';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close?.();
  }
}

function clearCanvas(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx?.clearRect(0, 0, canvas.width, canvas.height);
  canvas.width = 0;
  canvas.height = 0;
}

export async function ocrSlipInBrowser(file, onProgress = () => {}) {
  let canvas = null;
  let worker = null;
  try {
    onProgress('อัปโหลด 1 รูป · กำลังเตรียมภาพสลิป 1/1 (0%)…', { status: 'busy', current: 1, total: 1, percent: 0 });
    try {
      canvas = await prepareSlipCanvas(file);
    } catch {
      canvas = null;
    }

    onProgress('อัปโหลด 1 รูป · กำลังโหลดตัวอ่านสลิป 1/1 (10%)…', { status: 'busy', current: 1, total: 1, percent: 10 });
    const { createWorker } = await import('tesseract.js');
    worker = await createWorker('tha+eng', 1, {
      logger: m => {
        if (m?.status === 'recognizing text' && typeof m.progress === 'number') {
          const pct = Math.max(10, Math.min(99, Math.round(10 + m.progress * 89)));
          onProgress(`อัปโหลด 1 รูป · กำลังอ่านสลิป 1/1 (${pct}%)…`, { status: 'busy', current: 1, total: 1, percent: pct });
        }
      }
    });

    const result = await worker.recognize(canvas || file);
    const text = result?.data?.text || '';
    onProgress('✓ อ่านสลิปครบ 1/1 รูป (100%)', { status: 'ok', current: 1, total: 1, percent: 100 });
    return {
      text,
      parsed: parseSlipText(text)
    };
  } finally {
    if (worker) {
      await worker.terminate().catch(() => {});
    }
    clearCanvas(canvas);
  }
}

export async function ocrMultipleSlipsInBrowser(files, onProgress = () => {}) {
  const list = [...(files || [])];
  if (!list.length) return [];
  let worker = null;
  const results = [];
  let curIdx = 0;

  try {
    onProgress(`อัปโหลด ${list.length} รูป · กำลังเตรียมตัวอ่านสลิป 1/${list.length} (0%)…`, { status: 'busy', current: 1, total: list.length, percent: 0 });
    const { createWorker } = await import('tesseract.js');
    worker = await createWorker('tha+eng', 1, {
      logger: m => {
        if (m?.status === 'recognizing text' && typeof m.progress === 'number') {
          const overallPct = Math.min(99, Math.round(((curIdx + m.progress) / list.length) * 100));
          onProgress(`อัปโหลด ${list.length} รูป · กำลังอ่านสลิป ${curIdx + 1}/${list.length} (${overallPct}%)…`, {
            status: 'busy',
            current: curIdx + 1,
            total: list.length,
            percent: overallPct
          });
        }
      }
    });

    for (let i = 0; i < list.length; i++) {
      curIdx = i;
      const file = list[i];
      let canvas = null;
      const basePct = Math.round((i / list.length) * 100);
      onProgress(`อัปโหลด ${list.length} รูป · กำลังอ่านสลิป ${i + 1}/${list.length} (${basePct}%)…`, {
        status: 'busy',
        current: i + 1,
        total: list.length,
        percent: basePct
      });
      try {
        try { canvas = await prepareSlipCanvas(file); } catch { canvas = null; }
        const res = await worker.recognize(canvas || file);
        const text = res?.data?.text || '';
        results.push({ fileName: file.name, parsed: parseSlipText(text), error: null });
      } catch (err) {
        results.push({ fileName: file.name, parsed: null, error: err?.message || 'อ่านสลิปไม่สำเร็จ' });
      } finally {
        clearCanvas(canvas);
      }
    }
    onProgress(`✓ ประมวลผลครบ ${list.length}/${list.length} รูป (100%)`, {
      status: 'ok',
      current: list.length,
      total: list.length,
      percent: 100
    });
    return results;
  } finally {
    if (worker) {
      await worker.terminate().catch(() => {});
    }
  }
}

function toCeYear(rawYear) {
  let y = Number(rawYear);
  if (!Number.isFinite(y)) return new Date().getFullYear();
  if (y < 100) {
    // สลิปไทยมักใช้ พ.ศ. 2 หลัก เช่น 69 (= 2569 -> 2026)
    y = y >= 55 ? 2500 + y - 543 : 2000 + y;
  } else if (y >= 2400) {
    y -= 543;
  }
  return y;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function validYmd(y, m, d) {
  if (y < 2015 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

function normalizeOcrDigits(raw) {
  return String(raw || '')
    .replace(/[Oo]/g, '0')
    .replace(/[lI](?=\d)/g, '1')
    .replace(/(?<=\d)[lI]/g, '1');
}

function extractAmount(lines) {
  const ignoreLine = /ค่าธรรมเนียม|fee|ยอดคงเหลือ|balance|เลขที่|อ้างอิง|ref|รหัส|tax\s*id|ประจำตัวผู้เสียภาษี|สาขาที่|qty|จำนวนชิ้น|จำนวนรายการ|โทร|tel|phone|id\b/i;
  const preferLine = /จำนวนเงิน|จำนวน|ยอดเงิน|ยอดโอน|ยอดชำระ|ชำระเงิน|โอนเงิน|รวมทั้งสิ้น|amount|total|paid|บาท|thb|฿/i;

  const parseNum = raw => {
    const cleaned = normalizeOcrDigits(raw)
      .replace(/,/g, '')
      .replace(/\s*\.\s*/g, '.')
      .replace(/\s+/g, '');
    const n = Number(cleaned);
    return Number.isFinite(n) && n > 0 && n < 10000000 ? Math.round(n * 100) / 100 : null;
  };

  const candidates = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (ignoreLine.test(line)) continue;
    const hasPrefer = preferLine.test(line);
    const hasCurrency = /บาท|thb|฿/i.test(line);
    // รองรับรูปแบบ 1,250.50, ฿1,250.50, 120 . 50 และ THB450.00
    const normalizedLine = line.replace(/(?:฿|THB)\s*(?=\d)/gi, '฿ ');
    const matches = [...normalizedLine.matchAll(/(?:^|[^\d])(\d{1,3}(?:,\d{3})*(?:\s*\.\s*\d{2})|\d+(?:\s*\.\s*\d{2}))(?!\d)/g)];
    for (const m of matches) {
      const val = parseNum(m[1]);
      if (val !== null) {
        let score = 1;
        if (hasPrefer) score += 5;
        if (hasCurrency) score += 3;
        if (/\.\s*\d{2}$/.test(m[1])) score += 2;
        if (!hasPrefer && i > 0 && preferLine.test(lines[i - 1]) && !ignoreLine.test(lines[i - 1])) score += 3;
        candidates.push({ val, score, raw: m[1].trim() });
      }
    }
  }

  if (candidates.length) {
    candidates.sort((a, b) => b.score - a.score || b.val - a.val);
    const best = candidates[0];
    const distinctAlt = candidates.find(c => c.val !== best.val && best.score - c.score <= 2);
    const amountConfidence = best.score >= 8 && !distinctAlt ? 'high' : 'low';
    return {
      amount: best.val,
      amountConfidence,
      ambiguous: Boolean(distinctAlt),
      candidates: [...new Set(candidates.map(c => c.val))].slice(0, 4)
    };
  }

  // Fallback: ตัวเลขแบบไม่มีทศนิยมหลังคำว่า บาท / จำนวน / THB
  const joined = lines.join('\n');
  const fb = joined.match(/(?:จำนวน(?:เงิน)?|ยอดเงิน|ยอดโอน|amount|total)[^\d\n]{0,20}(\d{1,7}(?:,\d{3})*(?:\.\d{1,2})?)/i);
  if (fb) {
    const val = parseNum(fb[1]);
    if (val !== null) {
      return { amount: val, amountConfidence: 'low', ambiguous: false, candidates: [val] };
    }
  }
  return { amount: null, amountConfidence: 'none', ambiguous: false, candidates: [] };
}

function extractDateTime(text) {
  let date = null;
  let time = null;

  // 1) รูปแบบเดือนภาษาไทย: 14 พ.ย. 69 / 14 พ.ย. 2569 / 14 พฤศจิกายน 2569
  const thMonthNames = Object.keys(TH_MONTHS).sort((a, b) => b.length - a.length).map(k => k.replace(/\./g, '\\.?')).join('|');
  const thRe = new RegExp(`(\\d{1,2})\\s*(${thMonthNames})\\s*(\\d{2,4})`, 'i');
  const thMatch = text.match(thRe);
  if (thMatch) {
    const d = Number(thMatch[1]);
    const rawM = thMatch[2].replace(/\s+/g, '');
    const mKey = Object.keys(TH_MONTHS).find(k => k.replace(/\./g, '') === rawM.replace(/\./g, ''));
    const y = toCeYear(thMatch[3]);
    if (mKey) date = validYmd(y, TH_MONTHS[mKey], d);
  }

  // 2) รูปแบบเดือนอังกฤษ: 14 Nov 2026 / 14 Nov 26
  if (!date) {
    const enMonthNames = Object.keys(EN_MONTHS).sort((a, b) => b.length - a.length).join('|');
    const enRe = new RegExp(`(\\d{1,2})\\s+(${enMonthNames})\\s+(\\d{2,4})`, 'i');
    const enMatch = text.match(enRe);
    if (enMatch) {
      const d = Number(enMatch[1]);
      const m = EN_MONTHS[enMatch[2].toLowerCase()];
      const y = toCeYear(enMatch[3]);
      if (m) date = validYmd(y, m, d);
    }
  }

  // 3) รูปแบบ ISO YYYY-MM-DD
  if (!date) {
    const isoMatch = text.match(/\b(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})\b/);
    if (isoMatch) {
      const y = toCeYear(isoMatch[1]);
      const m = Number(isoMatch[2]);
      const d = Number(isoMatch[3]);
      date = validYmd(y, m, d);
    }
  }

  // 4) รูปแบบตัวเลข DD/MM/YYYY, DD-MM-YYYY หรือ DD.MM.YYYY
  if (!date) {
    const numMatch = text.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/);
    if (numMatch) {
      const d = Number(numMatch[1]);
      const m = Number(numMatch[2]);
      const y = toCeYear(numMatch[3]);
      date = validYmd(y, m, d);
    }
  }

  // เวลา HH:MM (หรือ HH.MM น.)
  const timeMatch = text.match(/(?:^|[\s\-,])([01]?\d|2[0-3])[:.]([0-5]\d)(?::[0-5]\d)?\s*(?:น\.?|hrs?|am|pm)?/im);
  if (timeMatch) {
    time = `${pad2(Number(timeMatch[1]))}:${timeMatch[2]}`;
  }

  const now = new Date();
  return {
    date: date || localDateStr(),
    time: time || `${pad2(now.getHours())}:${pad2(now.getMinutes())}`,
    detectedDate: Boolean(date),
    detectedTime: Boolean(time),
    dateConfidence: date ? 'high' : 'none',
    timeConfidence: time ? 'high' : 'none'
  };
}

const SLIP_WATERMARK_RE = /^(?:kept(?:\s+by\s+krungsri)?|by\s+krungsri|make\s+by\s+kbank|k\s*\+|scb|krungsri)$/i;
const INLINE_WATERMARK_RE = /\b(?:kept(?:\s+by\s+krungsri)?|by\s+krungsri)\b/gi;
const SLIP_SKIP_LINE_RE = /^(?:k\+|kbank|scb|krungthai|ktb|bbl|bay|krungsri|ttb|gsb|kept|promptpay|พร้อมเพย์|โอนเงินสำเร็จ|ทำรายการสำเร็จ|จ่ายบิลสำเร็จ|ชำระเงินสำเร็จ|สำเร็จ|successful|completed|จาก|from|เลขที่รายการ|เลขที่อ้างอิง|รหัสอ้างอิง|ref|fee|ค่าธรรมเนียม|จำนวน|amount|ยอด|สแกนเพื่อตรวจสอบ|สแกน|ตรวจสอบสลิป|verify|qr)/i;
const SLIP_MASKED_ACCT_RE = /^[oOxX\d*\-.\s]{5,}$/;
const SLIP_BANK_LINE_RE = /^(?:ธ\.|ธนาคาร|krungsri|kbank|กสิกร|scb|ไทยพาณิชย์|กรุงไทย|bbl|กรุงเทพ|ttb|gsb|promptpay|พร้อมเพย์)/i;
const STRONG_MEMO_LABEL_RE = /(?:บัน\s*ทึก\s*ช่วย\s*จำ|ช่วย\s*จำ|หมาย\s*เหตุ|บันทึก(?=\s*[:\-])|\bmemos?\b|\bnotes?\b|\bremarks?\b|\bcomments?\b)/i;
const MEMO_LABEL_RE = /(?:บัน\s*ทึก\s*ช่วย\s*จำ|ช่วย\s*จำ|หมาย\s*เหตุ|ราย\s*ละเอียด(?:เพิ่มเติม|การโอน)?|ข้อ\s*ความ(?:เพิ่มเติม)?|บันทึก(?=\s*[:\-])|\bmemos?\b|\bnotes?\b|\bremarks?\b|\bcomments?\b)/i;
const TO_LABEL_RE = /(?:ไปยังบัญชี|ไปยัง|ถึง|ผู้รับเงิน|ผู้รับโอน|ชื่อร้าน|ร้านค้า|\bto\b|\bmerchant\b|\bbiller\b|\bpaid to\b)/i;

function stripSlipArtifacts(text) {
  return normalizeThaiText(text)
    .replace(INLINE_WATERMARK_RE, ' ')
    .replace(/^[\s•·|©®™*#@\[\]()<>\\/_:\-–—]+/, '')
    .replace(/[\s•·|©®™\[\]()<>\\/_]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isUsefulCandidateLine(line) {
  const cleaned = stripSlipArtifacts(line);
  if (!cleaned) return false;
  if (SLIP_WATERMARK_RE.test(cleaned)) return false;
  if (SLIP_SKIP_LINE_RE.test(cleaned)) return false;
  if (SLIP_BANK_LINE_RE.test(cleaned)) return false;
  if (SLIP_MASKED_ACCT_RE.test(cleaned) && /[xX*]|\d{4,}/.test(cleaned)) return false;
  if (/^\d[\d,.]*(?:\s*(?:บาท|thb|฿))?$/i.test(cleaned)) return false;
  if (cleaned.replace(/[^\p{L}\p{N}]/gu, '').length < 1) return false;
  return true;
}

function extractMerchantAndNote(rawLines) {
  const lines = (rawLines || []).map(l => normalizeThaiText(l).trim()).filter(Boolean);
  let merchant = '';
  let note = '';

  // 1) ดึงหมายเหตุ / บันทึกช่วยจำ (ให้ความสำคัญกับป้ายกำกับหมายเหตุโดยตรงก่อนคำว่า "รายละเอียด" ที่อาจเป็นหัวข้อบนสลิป)
  const strongMemoIdx = lines.findIndex(l => STRONG_MEMO_LABEL_RE.test(l));
  const memoIdx = strongMemoIdx >= 0 ? strongMemoIdx : lines.findIndex(l => MEMO_LABEL_RE.test(l));
  if (memoIdx >= 0) {
    const activeMemoRe = strongMemoIdx >= 0 ? STRONG_MEMO_LABEL_RE : MEMO_LABEL_RE;
    const match = lines[memoIdx].match(activeMemoRe);
    const afterLabel = match ? lines[memoIdx].slice(match.index + match[0].length) : '';
    const inline = stripSlipArtifacts(afterLabel);
    if (inline && !SLIP_SKIP_LINE_RE.test(inline) && !SLIP_WATERMARK_RE.test(inline)) {
      note = inline;
      // เผื่อหมายเหตุตัดบรรทัดต่ออีก 1 บรรทัด (ไม่รวม QR / boilerplate)
      const cont = lines[memoIdx + 1];
      if (cont && isUsefulCandidateLine(cont) && !TO_LABEL_RE.test(cont) && !MEMO_LABEL_RE.test(cont)) {
        const cleanedCont = stripSlipArtifacts(cont);
        if (cleanedCont && cleanedCont.length <= 60) {
          note = `${note} ${cleanedCont}`.trim();
        }
      }
    } else {
      for (let j = memoIdx + 1; j <= Math.min(lines.length - 1, memoIdx + 3); j++) {
        if (!isUsefulCandidateLine(lines[j])) continue;
        if (TO_LABEL_RE.test(lines[j])) continue;
        note = stripSlipArtifacts(lines[j]);
        break;
      }
    }
  }

  // 2) ดึงผู้รับเงิน / ร้านค้า จากป้ายกำกับ "ไปยัง / ถึง / ผู้รับเงิน / To / Merchant"
  const toIdx = lines.findIndex(l => TO_LABEL_RE.test(l) && !MEMO_LABEL_RE.test(l));
  if (toIdx >= 0) {
    const match = lines[toIdx].match(TO_LABEL_RE);
    const afterLabel = match ? lines[toIdx].slice(match.index + match[0].length) : '';
    const inline = stripSlipArtifacts(afterLabel);
    if (inline && !SLIP_SKIP_LINE_RE.test(inline) && !SLIP_BANK_LINE_RE.test(inline) && !(SLIP_MASKED_ACCT_RE.test(inline) && /[xX*]|\d{4,}/.test(inline))) {
      merchant = inline;
    } else {
      for (let j = toIdx + 1; j <= Math.min(lines.length - 1, toIdx + 3); j++) {
        if (!isUsefulCandidateLine(lines[j]) || MEMO_LABEL_RE.test(lines[j])) continue;
        merchant = stripSlipArtifacts(lines[j]);
        break;
      }
    }
  }

  // 3) สลิปแบบไม่มีคำว่า "ไปยัง" (เช่น K+): มีบล็อก "ผู้โอน -> ธนาคาร/เลขบัญชี" ตามด้วยบล็อก "ผู้รับ -> ธนาคาร/เลขบัญชี"
  if (!merchant) {
    const maskedIndices = [];
    for (let i = 0; i < lines.length; i++) {
      const c = stripSlipArtifacts(lines[i]);
      if (SLIP_MASKED_ACCT_RE.test(c) && /[xX*]/.test(c)) {
        maskedIndices.push(i);
      }
    }
    if (maskedIndices.length >= 2) {
      const secondAcctIdx = maskedIndices[1];
      for (let j = secondAcctIdx - 1; j >= Math.max(0, maskedIndices[0] + 1); j--) {
        if (!isUsefulCandidateLine(lines[j]) || MEMO_LABEL_RE.test(lines[j])) continue;
        merchant = stripSlipArtifacts(lines[j]);
        break;
      }
    }
  }

  // 4) Fallback จากชื่อร้าน/นิติบุคคลที่รู้จัก
  if (!merchant) {
    const shopHit = lines.find(l => {
      const c = stripSlipArtifacts(l);
      return /(?:7-?eleven|cp\s*all|grab|lineman|line\s*man|shopee|lazada|amazon|starbucks|cafe|coffee|lotus|big\s*c|makro|tops|central|foodpanda|robinhood|bts|mrt|ptt|bangchak|shell|true|ais|dtac|บริษัท|ร้าน|หจก|บจก)/i.test(c)
        && !SLIP_SKIP_LINE_RE.test(c)
        && !MEMO_LABEL_RE.test(c);
    });
    if (shopHit) merchant = stripSlipArtifacts(shopHit);
  }

  return {
    merchant: merchant.replace(/\s{2,}/g, ' ').slice(0, 80),
    note: note.replace(/\s{2,}/g, ' ').slice(0, 120)
  };
}

export function parseSlipText(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map(l => normalizeThaiText(l).trim())
    .filter(Boolean);

  const amountInfo = extractAmount(lines);
  const amount = amountInfo.amount;
  const { date, time, detectedDate, detectedTime, dateConfidence, timeConfidence } = extractDateTime(lines.join('\n'));
  const { merchant, note } = extractMerchantAndNote(lines);

  const informativeLines = lines
    .filter(l => isUsefulCandidateLine(l) && !MEMO_LABEL_RE.test(l) && !TO_LABEL_RE.test(l))
    .map(stripSlipArtifacts)
    .filter(Boolean)
    .join(' ');

  let category = 'อื่น ๆ';
  let categorySource = 'none';
  if (note) {
    const g = guessExpenseCategory(note);
    if (g !== 'อื่น ๆ') { category = g; categorySource = 'note'; }
  }
  if (category === 'อื่น ๆ' && merchant) {
    const g = guessExpenseCategory(merchant);
    if (g !== 'อื่น ๆ') { category = g; categorySource = 'merchant'; }
  }
  if (category === 'อื่น ๆ' && informativeLines) {
    const g = guessExpenseCategory(informativeLines);
    if (g !== 'อื่น ๆ') { category = g; categorySource = 'text'; }
  }

  const warnings = [];
  if (amount === null) warnings.push('ไม่พบยอดเงินที่ชัดเจน กรุณากรอกด้วยตนเอง');
  else if (amountInfo.ambiguous) warnings.push('พบตัวเลขหลายยอดใกล้เคียงกัน กรุณาตรวจสอบยอดเงิน');
  else if (amountInfo.amountConfidence === 'low') warnings.push('ความมั่นใจของยอดเงินต่ำ กรุณาตรวจสอบอีกครั้ง');
  if (!detectedDate) warnings.push('ไม่พบวันที่บนสลิป (แสดงวันที่วันนี้ให้ชั่วคราว)');
  if (!detectedTime) warnings.push('ไม่พบเวลาบนสลิป (แสดงเวลาปัจจุบันให้ชั่วคราว)');
  if (!merchant) warnings.push('ไม่พบชื่อร้านค้า/ผู้รับเงิน');

  const confidence = {
    amount: amountInfo.amountConfidence,
    date: dateConfidence,
    time: timeConfidence,
    merchant: merchant ? 'high' : 'none',
    note: note ? 'high' : 'none',
    category: categorySource === 'note' || categorySource === 'merchant' ? 'high' : (categorySource === 'text' ? 'low' : 'none'),
    overall: amountInfo.amountConfidence === 'high' && detectedDate && merchant ? 'high' : (amount !== null ? 'low' : 'none')
  };

  return {
    amount,
    amountCandidates: amountInfo.candidates,
    date,
    time,
    detectedDate,
    detectedTime,
    merchant,
    note,
    category,
    confidence,
    warnings,
    rawText: lines.join('\n').slice(0, 1200)
  };
}
