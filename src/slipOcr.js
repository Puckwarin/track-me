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

const BANK_PATTERNS = [
  { name: 'ธ.กสิกรไทย (KBank)', re: /(?:ธ\.?\s*กสิกร(?:ไทย)?|ธนาคารกสิกรไทย|\bkbank\b|\bk\s*\+|\bk\s*plus\b|make\s+by\s+kbank)/i },
  { name: 'ธ.ไทยพาณิชย์ (SCB)', re: /(?:ธ\.?\s*ไทยพาณิชย์|ธนาคารไทยพาณิชย์|\bscb(?:\s*easy)?\b)/i },
  { name: 'ธ.กรุงไทย (KTB)', re: /(?:ธ\.?\s*กรุงไทย|ธนาคารกรุงไทย|\bkrungthai(?:\s*next)?\b|\bktb\b)/i },
  { name: 'ธ.กรุงเทพ (BBL)', re: /(?:ธ\.?\s*กรุงเทพ|ธนาคารกรุงเทพ|\bbangkok\s*bank\b|\bbbl\b)/i },
  { name: 'ธ.กรุงศรี (Krungsri)', re: /(?:ธ\.?\s*กรุงศรี(?:อยุธยา)?|ธนาคารกรุงศรี|\bkrungsri\b|\bkept(?:\s+by\s+krungsri)?\b|\bbay\b)/i },
  { name: 'ทีทีบี (ttb)', re: /(?:ธ\.?\s*ทหารไทยธนชาต|ธนาคารทีทีบี|\bttb(?:\s*touch)?\b|\btmb\b)/i },
  { name: 'ธ.ออมสิน (GSB)', re: /(?:ธ\.?\s*ออมสิน|ธนาคารออมสิน|\bgsb\b|\bmymo\b)/i },
  { name: 'ธ.ก.ส. (BAAC)', re: /(?:ธ\.?\s*ก\.?\s*ส\.?|เพื่อการเกษตร|\bbaac\b)/i },
  { name: 'TrueMoney Wallet', re: /(?:ทรูมันนี่|truemoney(?:\s*wallet)?)/i },
  { name: 'พร้อมเพย์ (PromptPay)', re: /(?:พร้อมเพย์|\bpromptpay\b)/i }
];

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
  } catch {
    return null;
  }
}

export function computeEmvCoCrc16(payloadWithoutCrcValue) {
  const s = String(payloadWithoutCrcValue || '');
  let crc = 0xffff;
  for (let i = 0; i < s.length; i += 1) {
    crc ^= (s.charCodeAt(i) & 0xff) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) ? (((crc << 1) ^ 0x1021) & 0xffff) : ((crc << 1) & 0xffff);
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function parseEmvCoQrPayload(rawPayload) {
  const empty = { valid: false, amount: null, merchant: '', ref: '', currency: '', crcValid: null, invalidReason: '' };
  const s = String(rawPayload || '').trim();
  if (s.length < 16 || /^https?:\/\//i.test(s) || !/^\d{4}/.test(s)) return empty;

  const parseTlv = str => {
    const tags = new Map();
    let i = 0;
    while (i + 4 <= str.length) {
      const id = str.slice(i, i + 2);
      const lenStr = str.slice(i + 2, i + 4);
      if (!/^\d{2}$/.test(id) || !/^\d{2}$/.test(lenStr)) return null;
      const len = Number(lenStr);
      const start = i + 4;
      const end = start + len;
      if (end > str.length) return null;
      tags.set(id, str.slice(start, end));
      i = end;
    }
    return i === str.length ? tags : null;
  };

  const root = parseTlv(s);
  if (!root || !root.has('00')) return { ...empty, invalidReason: 'malformed_tlv' };

  // Verify EMVCo CRC-16/CCITT-FALSE when tag 63 is present at the tail
  let crcValid = null;
  if (root.has('63')) {
    const crcTagVal = String(root.get('63') || '').toUpperCase();
    const expectedTail = `6304${crcTagVal}`;
    if (crcTagVal.length !== 4 || !/^[0-9A-F]{4}$/.test(crcTagVal) || !s.toUpperCase().endsWith(expectedTail)) {
      return { ...empty, crcValid: false, invalidReason: 'crc_malformed' };
    }
    const computed = computeEmvCoCrc16(s.slice(0, s.length - 4));
    crcValid = computed === crcTagVal;
    if (!crcValid) {
      return { ...empty, crcValid: false, invalidReason: 'crc_mismatch' };
    }
  }

  let amount = null;
  const currency = String(root.get('53') || '');
  const rawAmt = root.get('54');
  if (rawAmt) {
    if (!/^\d+(?:\.\d{1,2})?$/.test(rawAmt)) {
      return { ...empty, crcValid, invalidReason: 'invalid_amount' };
    }
    const n = Number(rawAmt);
    if (Number.isFinite(n) && n > 0 && n < 10000000) {
      amount = Math.round(n * 100) / 100;
    }
  }

  let ref = '';
  for (const parentId of ['62', '30', '29']) {
    const subRaw = root.get(parentId);
    if (!subRaw) continue;
    const sub = parseTlv(subRaw);
    if (!sub) continue;
    const cand = sub.get('05') || sub.get('01') || sub.get('02') || sub.get('03') || '';
    if (cand && cand.length >= 6 && /^[A-Za-z0-9\-_.]+$/.test(cand)) {
      ref = cand;
      break;
    }
  }
  if (!ref && root.get('00')) {
    const sub00 = parseTlv(root.get('00'));
    const txRef = sub00?.get('02');
    if (txRef && txRef.length >= 6) ref = txRef;
  }

  return {
    valid: true,
    amount,
    merchant: String(root.get('59') || '').trim().slice(0, 80),
    ref: String(ref || '').slice(0, 48),
    currency,
    crcValid,
    invalidReason: ''
  };
}

export function computeContentBoundsFromRgba(rgba, width, height) {
  if (!rgba || width < 40 || height < 40) {
    return { x: 0, y: 0, width, height };
  }
  const lum = idx => 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
  let borderSum = 0;
  let borderCount = 0;
  for (let x = 0; x < width; x += 4) {
    borderSum += lum((x) * 4) + lum(((height - 1) * width + x) * 4);
    borderCount += 2;
  }
  for (let y = 0; y < height; y += 4) {
    borderSum += lum((y * width) * 4) + lum((y * width + (width - 1)) * 4);
    borderCount += 2;
  }
  const bgLum = borderCount ? borderSum / borderCount : 255;

  const rowHasContent = y => {
    let diffPx = 0;
    for (let x = 0; x < width; x += 3) {
      const idx = (y * width + x) * 4;
      if (rgba[idx + 3] < 20) continue;
      if (Math.abs(lum(idx) - bgLum) > 22) diffPx += 1;
    }
    return diffPx >= 2;
  };
  const colHasContent = x => {
    let diffPx = 0;
    for (let y = 0; y < height; y += 3) {
      const idx = (y * width + x) * 4;
      if (rgba[idx + 3] < 20) continue;
      if (Math.abs(lum(idx) - bgLum) > 22) diffPx += 1;
    }
    return diffPx >= 2;
  };

  let top = 0;
  let bottom = height - 1;
  let left = 0;
  let right = width - 1;
  while (top < height * 0.4 && !rowHasContent(top)) top += 1;
  while (bottom > top + height * 0.3 && !rowHasContent(bottom)) bottom -= 1;
  while (left < width * 0.35 && !colHasContent(left)) left += 1;
  while (right > left + width * 0.3 && !colHasContent(right)) right -= 1;

  const pad = Math.round(Math.min(width, height) * 0.02);
  const cx = Math.max(0, left - pad);
  const cy = Math.max(0, top - pad);
  const cw = Math.min(width - cx, right - cx + 1 + pad * 2);
  const ch = Math.min(height - cy, bottom - cy + 1 + pad * 2);
  if (cw < width * 0.3 || ch < height * 0.3) {
    return { x: 0, y: 0, width, height };
  }
  return { x: cx, y: cy, width: cw, height: ch };
}

export function enhanceSlipImageData(imageData) {
  const { data, width, height } = imageData;
  const total = width * height;
  if (!data || total <= 0) {
    return {
      inverted: false, meanLum: 255, pLow: 255, pHigh: 255, span: 0,
      isTooDark: false, isOverexposed: false, lowContrast: true, sharpnessScore: 0, isBlurry: true
    };
  }

  const gray = new Uint8Array(total);
  const hist = new Uint32Array(256);
  let sum = 0;
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const l = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    gray[p] = l;
    hist[l] += 1;
    sum += l;
  }
  const meanLum = sum / total;
  const inverted = meanLum < 105;

  if (inverted) {
    hist.fill(0);
    for (let p = 0; p < total; p += 1) {
      const inv = 255 - gray[p];
      gray[p] = inv;
      hist[inv] += 1;
    }
  }

  let acc = 0;
  let pLow = 0;
  let pHigh = 255;
  const lowThresh = total * 0.02;
  const highThresh = total * 0.94;
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v];
    if (acc >= lowThresh && pLow === 0) pLow = v;
    if (acc >= highThresh) {
      pHigh = v;
      break;
    }
  }
  const span = Math.max(0, pHigh - pLow);
  const normSpan = Math.max(24, span);
  const isOverexposed = !inverted && meanLum >= 230 && pLow >= 140;
  const lowContrast = span < 80;
  const isCleanDigitalLight = !inverted && !isOverexposed && meanLum >= 165 && pHigh >= 242 && pLow <= 75;

  // Lightweight sampled gradient-energy sharpness check to flag blurry photos before trusting OCR
  let gradSum = 0;
  let gradCount = 0;
  const step = Math.max(1, Math.floor(Math.min(width, height) / 80));
  for (let y = 1; y < height - 1; y += step) {
    for (let x = 1; x < width - 1; x += step) {
      const p = y * width + x;
      const gx = Math.abs(gray[p + 1] - gray[p - 1]);
      const gy = Math.abs(gray[p + width] - gray[p - width]);
      gradSum += gx + gy;
      gradCount += 1;
    }
  }
  const sharpnessScore = gradCount ? Math.round((gradSum / gradCount) * 10) / 10 : 0;
  const isBlurry = width >= 32 && height >= 32 && span >= 30 && sharpnessScore < 10;

  const stretched = new Uint8Array(total);
  if (isCleanDigitalLight) {
    // Crisp digital light-paper slips: wipe high-key watermarks (>=208) while preserving antialiased edges without ringing
    for (let p = 0; p < total; p += 1) {
      const g = gray[p];
      stretched[p] = g >= 208 ? 255 : Math.max(0, Math.min(255, Math.round((g / 208) * 242)));
    }
  } else if (isOverexposed) {
    // Overexposed/washed-out receipts: pull faint mid-high ink down for better contrast
    const low = Math.max(0, pLow - 15);
    const hi = Math.max(low + 24, pHigh);
    for (let p = 0; p < total; p += 1) {
      const rel = Math.max(0, Math.min(1, (gray[p] - low) / (hi - low)));
      const gamma = Math.pow(rel, 1.35);
      stretched[p] = Math.round(gamma * 255);
    }
  } else {
    for (let p = 0; p < total; p += 1) {
      let val = Math.round(((gray[p] - pLow) / normSpan) * 255);
      if (val < 0) val = 0;
      else if (val > 255) val = 255;
      if (val >= 224) val = 255;
      stretched[p] = val;
    }
  }

  // Light 3x3 unsharp-mask sharpen only on low-contrast camera/dim/overexposed slips (avoid ringing on crisp digital fonts)
  const applySharpen = !isCleanDigitalLight && (span < 165 || isOverexposed);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = y * width + x;
      let out = stretched[p];
      if (applySharpen && x > 0 && x < width - 1 && y > 0 && y < height - 1) {
        const blur = (
          stretched[p - width]
          + stretched[p + width]
          + stretched[p - 1]
          + stretched[p + 1]
        ) >> 2;
        out = Math.max(0, Math.min(255, Math.round(out + (out - blur) * 0.35)));
      }
      const idx = p * 4;
      data[idx] = out;
      data[idx + 1] = out;
      data[idx + 2] = out;
      data[idx + 3] = 255;
    }
  }

  return {
    inverted,
    meanLum: Math.round(meanLum),
    pLow,
    pHigh,
    span,
    isTooDark: inverted,
    isOverexposed,
    lowContrast,
    sharpnessScore,
    isBlurry
  };
}

function estimateMicroSkewAngle(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  if (w < 120 || h < 120) return 0;
  const scale = Math.min(1, 240 / Math.max(w, h));
  const sw = Math.max(40, Math.round(w * scale));
  const sh = Math.max(40, Math.round(h * scale));
  const probe = document.createElement('canvas');
  probe.width = sw;
  probe.height = sh;
  const pCtx = probe.getContext('2d', { willReadFrequently: true });
  if (!pCtx) return 0;
  pCtx.drawImage(canvas, 0, 0, sw, sh);
  const { data } = pCtx.getImageData(0, 0, sw, sh);
  clearCanvas(probe);

  const scoreAngle = deg => {
    const rad = (deg * Math.PI) / 180;
    const sinA = Math.sin(rad);
    const cosA = Math.cos(rad);
    const cx = sw / 2;
    const cy = sh / 2;
    const rowDark = new Float32Array(sh);
    for (let y = 0; y < sh; y += 2) {
      for (let x = 0; x < sw; x += 2) {
        const dark = 255 - data[(y * sw + x) * 4];
        if (dark < 40) continue;
        const ry = Math.round((x - cx) * sinA + (y - cy) * cosA + cy);
        if (ry >= 0 && ry < sh) rowDark[ry] += dark;
      }
    }
    let energy = 0;
    for (let i = 0; i < sh; i += 1) energy += rowDark[i] * rowDark[i];
    return energy;
  };

  const baseScore = scoreAngle(0);
  let bestAngle = 0;
  let bestScore = baseScore;
  for (const deg of [-3.5, -2.5, -1.5, -0.8, 0.8, 1.5, 2.5, 3.5]) {
    const sc = scoreAngle(deg);
    if (sc > bestScore) {
      bestScore = sc;
      bestAngle = deg;
    }
  }
  return bestScore > baseScore * 1.08 ? bestAngle : 0;
}

async function prepareSlipCanvas(file) {
  const bitmap = await createImageBitmap(file);
  let rawCanvas = null;
  let workCanvas = null;
  try {
    // Pass 1: Crop uniform borders / screenshots if present
    const sampleScale = Math.min(1, 480 / Math.max(bitmap.width || 1, bitmap.height || 1));
    rawCanvas = document.createElement('canvas');
    rawCanvas.width = Math.max(1, Math.round(bitmap.width * sampleScale));
    rawCanvas.height = Math.max(1, Math.round(bitmap.height * sampleScale));
    const rawCtx = rawCanvas.getContext('2d', { willReadFrequently: true });
    rawCtx.drawImage(bitmap, 0, 0, rawCanvas.width, rawCanvas.height);
    const sampleImg = rawCtx.getImageData(0, 0, rawCanvas.width, rawCanvas.height);
    const sampleBounds = computeContentBoundsFromRgba(sampleImg.data, rawCanvas.width, rawCanvas.height);
    clearCanvas(rawCanvas);
    rawCanvas = null;

    const sx = Math.max(0, Math.floor(sampleBounds.x / sampleScale));
    const sy = Math.max(0, Math.floor(sampleBounds.y / sampleScale));
    const sw = Math.max(1, Math.min(bitmap.width - sx, Math.ceil(sampleBounds.width / sampleScale)));
    const sh = Math.max(1, Math.min(bitmap.height - sy, Math.ceil(sampleBounds.height / sampleScale)));

    // Preserve horizontal glyph resolution on tall mobile screenshots (e.g. 1125x2532)
    const maxWidth = 1400;
    const maxHeight = 3200;
    const minWidth = 1050;
    let scale = 1;
    if (sw > maxWidth || sh > maxHeight) {
      scale = Math.min(maxWidth / sw, maxHeight / sh);
    } else if (sw < minWidth) {
      scale = Math.min(2.4, minWidth / sw, maxHeight / sh);
    }

    workCanvas = document.createElement('canvas');
    workCanvas.width = Math.max(1, Math.round(sw * scale));
    workCanvas.height = Math.max(1, Math.round(sh * scale));
    const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, workCanvas.width, workCanvas.height);
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, workCanvas.width, workCanvas.height);

    const imgData = ctx.getImageData(0, 0, workCanvas.width, workCanvas.height);
    const quality = enhanceSlipImageData(imgData);
    ctx.putImageData(imgData, 0, 0);

    const skewDeg = estimateMicroSkewAngle(workCanvas);
    if (skewDeg !== 0) {
      const deskewed = document.createElement('canvas');
      deskewed.width = workCanvas.width;
      deskewed.height = workCanvas.height;
      const dCtx = deskewed.getContext('2d', { willReadFrequently: true });
      dCtx.fillStyle = '#ffffff';
      dCtx.fillRect(0, 0, deskewed.width, deskewed.height);
      dCtx.translate(deskewed.width / 2, deskewed.height / 2);
      dCtx.rotate((skewDeg * Math.PI) / 180);
      dCtx.drawImage(workCanvas, -workCanvas.width / 2, -workCanvas.height / 2);
      clearCanvas(workCanvas);
      workCanvas = null;
      return { canvas: deskewed, quality: { ...quality, skewDeg } };
    }

    const ready = workCanvas;
    workCanvas = null;
    return { canvas: ready, quality: { ...quality, skewDeg } };
  } finally {
    clearCanvas(rawCanvas);
    clearCanvas(workCanvas);
    bitmap.close?.();
  }
}

async function tryDecodeSlipQr(source) {
  const Detector = globalThis?.BarcodeDetector;
  if (!source || typeof Detector !== 'function') return null;
  try {
    if (typeof Detector.getSupportedFormats === 'function') {
      const supported = await Detector.getSupportedFormats();
      if (Array.isArray(supported) && !supported.includes('qr_code')) return null;
    }
    const detector = new Detector({ formats: ['qr_code'] });
    const barcodes = await detector.detect(source);
    for (const code of barcodes || []) {
      const parsedQr = parseEmvCoQrPayload(code?.rawValue || '');
      if (parsedQr.valid) return parsedQr;
    }
  } catch {
    // Graceful no-op on unsupported formats or runtime errors
  }
  return null;
}

function scoreParsedSlip(parsed) {
  if (!parsed) return -1;
  let s = 0;
  if (parsed.amount !== null) s += parsed.confidence?.amount === 'high' ? 8 : 4;
  if (parsed.detectedDate) s += 4;
  if (parsed.detectedTime) s += 2;
  if (parsed.merchant) s += 3;
  if (parsed.recipientBank) s += 1;
  if (parsed.sender) s += 1;
  if (parsed.bank) s += 1;
  if (parsed.transactionRef) s += 2;
  if (parsed.note) s += 2;
  if (parsed.qrMatched) s += 3;
  return s;
}

async function recognizeSlipWithRegions(worker, source, rawFile, qrResult, imageQuality = null) {
  const fullRes = await worker.recognize(source || rawFile);
  const fullText = fullRes?.data?.text || '';
  let bestParsed = parseSlipText(fullText, { qr: qrResult, imageQuality });
  let bestText = fullText;
  let bestScore = scoreParsedSlip(bestParsed);

  const needsRegionFallback = Boolean(
    source
    && source.width > 200
    && source.height > 260
    && (
      bestParsed.amount === null
      || bestParsed.confidence?.amount !== 'high'
      || !bestParsed.detectedDate
      || !bestParsed.merchant
      || !bestParsed.transactionRef
    )
  );
  if (!needsRegionFallback) {
    return { text: bestText, parsed: bestParsed };
  }

  // Targeted region passes: Header (0..36%) and Body/Parties without bottom QR box (20..76%)
  const regions = [
    { yRatio: 0, hRatio: 0.36 },
    { yRatio: 0.20, hRatio: 0.56 }
  ];
  const regionTexts = [];
  for (const reg of regions) {
    let cropCanvas = null;
    try {
      const sy = Math.floor(source.height * reg.yRatio);
      const sh = Math.max(40, Math.min(source.height - sy, Math.ceil(source.height * reg.hRatio)));
      cropCanvas = document.createElement('canvas');
      cropCanvas.width = source.width;
      cropCanvas.height = sh;
      const cCtx = cropCanvas.getContext('2d', { willReadFrequently: true });
      cCtx.drawImage(source, 0, sy, source.width, sh, 0, 0, source.width, sh);
      const rRes = await worker.recognize(cropCanvas);
      if (rRes?.data?.text) regionTexts.push(rRes.data.text);
    } catch {
      // Ignore partial crop recognition failures
    } finally {
      clearCanvas(cropCanvas);
    }
  }

  if (regionTexts.length) {
    const regionsCombined = regionTexts.join('\n');
    const mergedText = [fullText, regionsCombined].filter(Boolean).join('\n');
    for (const candidateText of [regionsCombined, mergedText]) {
      const candidateParsed = parseSlipText(candidateText, { qr: qrResult, imageQuality });
      const candidateScore = scoreParsedSlip(candidateParsed);
      if (candidateScore > bestScore) {
        bestScore = candidateScore;
        bestText = candidateText;
        bestParsed = candidateParsed;
      }
    }
  }
  return { text: bestText, parsed: bestParsed };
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
    let imageQuality = null;
    try {
      const prepared = await prepareSlipCanvas(file);
      canvas = prepared?.canvas || prepared || null;
      imageQuality = prepared?.quality || null;
    } catch {
      canvas = null;
    }

    const qrResult = await tryDecodeSlipQr(canvas || file);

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

    const { text, parsed } = await recognizeSlipWithRegions(worker, canvas, file, qrResult, imageQuality);
    onProgress('✓ อ่านสลิปครบ 1/1 รูป (100%)', { status: 'ok', current: 1, total: 1, percent: 100 });
    return { text, parsed };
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
        let imageQuality = null;
        try {
          const prepared = await prepareSlipCanvas(file);
          canvas = prepared?.canvas || prepared || null;
          imageQuality = prepared?.quality || null;
        } catch {
          canvas = null;
        }
        const qrResult = await tryDecodeSlipQr(canvas || file);
        const { parsed } = await recognizeSlipWithRegions(worker, canvas, file, qrResult, imageQuality);
        results.push({ fileName: file.name, parsed, error: null });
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
    .replace(/[|lI](?=\d)/g, '1')
    .replace(/(?<=\d)[|lI]/g, '1');
}

function parseMoneyToken(raw) {
  const cleaned = normalizeOcrDigits(raw)
    .replace(/,/g, '')
    .replace(/\s*\.\s*/g, '.')
    .replace(/\s+/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 && n < 10000000 ? Math.round(n * 100) / 100 : null;
}

function extractFee(lines) {
  const feeRe = /(?:ค่าธรรมเนียม|\bfee\b)/i;
  for (const line of lines || []) {
    if (!feeRe.test(line)) continue;
    const normalized = line.replace(/(?:฿|THB)\s*(?=[\dOo|lI])/gi, '฿ ');
    const match = normalized.match(/([\dOo|lI]{1,3}(?:,[\dOo|lI]{3})*(?:\s*\.\s*[\dOo|lI]{1,2})|[\dOo|lI]+(?:\s*\.\s*[\dOo|lI]{1,2}))/);
    if (match) {
      const val = parseMoneyToken(match[1]);
      if (val !== null && val <= 10000) return val;
    }
  }
  return null;
}

function extractTransactionRef(lines) {
  const refLabelRe = /(?:เลขที่รายการ|เลขที่อ้างอิง|เลขอ้างอิง(?:\s*[12])?|รหัสอ้างอิง|หมายเลขอ้างอิง|\breference(?:\s*(?:id|no\.?|code))?\b|\btrans(?:action)?\s*(?:id|no\.?)\b|\btrx\s*id\b|\bref\.?\s*(?:id|no\.?)?\b)/i;
  const pickRefToken = str => {
    const matches = String(str || '').match(/[A-Za-z0-9][A-Za-z0-9\-_]{5,39}/g) || [];
    for (const tok of matches) {
      if (!/\d/.test(tok)) continue;
      if (isMaskedAccountLine(tok)) continue;
      if (/^\d{1,2}[:.]\d{2}$/.test(tok)) continue;
      return tok.slice(0, 48);
    }
    return '';
  };

  for (let i = 0; i < (lines || []).length; i++) {
    const line = lines[i];
    const m = line.match(refLabelRe);
    if (!m) continue;
    const tail = line.slice(m.index + m[0].length).replace(/^[\s:：\-–—]+/, '').trim();
    const inlineTok = pickRefToken(tail);
    if (inlineTok) return inlineTok;
    for (let look = 1; look <= 2 && i + look < lines.length; look++) {
      const next = stripSlipArtifacts(lines[i + look]);
      if (!next) continue;
      const nextTok = pickRefToken(next);
      if (nextTok && nextTok.length >= 8) return nextTok;
      if (!SLIP_WATERMARK_RE.test(next)) break;
    }
  }
  return '';
}

function extractAmount(lines, qrResult = null) {
  const ignoreLine = /ค่าธรรมเนียม|\bfee\b|ยอดคงเหลือ|\bbalance\b|เงินทอน|\bchange\b|รับเงิน|เงินสด|cash\s*tender|ส่วนลด|\bdiscount\b|ก่อนหักส่วนลด|\bsubtotal\b|เลขที่รายการ|เลขที่อ้างอิง|เลขอ้างอิง|รหัสอ้างอิง|เลขที่\b|อ้างอิง|\bref\b|รหัส|tax\s*id|ประจำตัวผู้เสียภาษี|สาขาที่|qty|จำนวนชิ้น|จำนวนรายการ|โทร|\btel\b|\bphone\b|\bpromptpay\s*id\b/i;
  const preferLine = /รวมทั้งสิ้น|grand\s*total|net\s*total|จำนวนเงินสุทธิ|ยอดชำระ|จำนวนเงิน|จำนวน|ยอดเงิน|ยอดโอน|ชำระเงิน|โอนเงิน|amount|total|paid|บาท|thb|฿/i;
  const strongTotalLine = /รวมทั้งสิ้น|grand\s*total|net\s*total|จำนวนเงินสุทธิ|ยอดชำระ|ยอดโอน|จำนวนเงิน/i;
  const standaloneMoneyLine = /^(?:฿|THB)?\s*[\dOo|lI]{1,3}(?:,[\dOo|lI]{3})*(?:\s*\.\s*[\dOo|lI]{2})\s*(?:บาท|THB)?$/i;

  const candidates = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (ignoreLine.test(line)) continue;
    // Skip standalone amount immediately continuing an ignored label (e.g., "ค่าธรรมเนียม\n0.00" or "เงินทอน\n50.00")
    if (i > 0 && ignoreLine.test(lines[i - 1]) && standaloneMoneyLine.test(line.trim())) continue;
    const hasPrefer = preferLine.test(line);
    const hasStrongTotal = strongTotalLine.test(line);
    const hasCurrency = /บาท|thb|฿/i.test(line);
    // รองรับรูปแบบ 1,250.50, ฿1,250.50, 120 . 50, THB450.00 และ OCR ที่เพี้ยนเลข 0/1
    const normalizedLine = line.replace(/(?:฿|THB)\s*(?=[\dOo|lI])/gi, '฿ ');
    const matches = [...normalizedLine.matchAll(/(?:^|[^\dA-Za-z])([\dOo|lI]{1,3}(?:,[\dOo|lI]{3})*(?:\s*\.\s*[\dOo|lI]{2})|[\dOo|lI]+(?:\s*\.\s*[\dOo|lI]{2}))(?![\dA-Za-z])/g)];
    for (const m of matches) {
      if (!/\d/.test(m[1])) continue;
      const val = parseMoneyToken(m[1]);
      if (val !== null && val > 0) {
        let score = 1;
        if (hasPrefer) score += 5;
        if (hasStrongTotal) score += 2;
        if (hasCurrency) score += 3;
        if (/\.\s*[\dOo|lI]{2}$/.test(m[1])) score += 2;
        if (!hasPrefer && i > 0 && preferLine.test(lines[i - 1]) && !ignoreLine.test(lines[i - 1])) score += 3;
        candidates.push({ val, score, raw: m[1].trim() });
      }
    }
  }

  // Fallback for integer amounts directly next to explicit currency/amount labels
  if (!candidates.length) {
    const joined = lines.filter((l, idx) => !ignoreLine.test(l) && !(idx > 0 && ignoreLine.test(lines[idx - 1]) && standaloneMoneyLine.test(l.trim()))).join('\n');
    const fb = joined.match(/(?:จำนวน(?:เงิน)?|ยอดเงิน|ยอดโอน|ยอดชำระ|amount|total)[^\d\n]{0,20}(\d{1,7}(?:,\d{3})*(?:\.\d{1,2})?)/i);
    if (fb) {
      const val = parseMoneyToken(fb[1]);
      if (val !== null && val > 0) {
        candidates.push({ val, score: 5, raw: fb[1] });
      }
    }
  }

  const qrAmount = qrResult?.valid && qrResult.amount !== null ? qrResult.amount : null;
  let qrMatched = false;
  let qrMismatch = false;

  if (candidates.length) {
    candidates.sort((a, b) => b.score - a.score || b.val - a.val);
    let best = candidates[0];
    if (qrAmount !== null) {
      const matching = candidates.find(c => Math.abs(c.val - qrAmount) <= 0.01);
      if (matching) {
        best = matching;
        qrMatched = true;
      } else {
        qrMismatch = true;
      }
    }
    const distinctAlt = candidates.find(c => c.val !== best.val && best.score - c.score <= 2);
    // CRITICAL: Never mark amountConfidence 'high' if QR amount conflicts with OCR amount
    const amountConfidence = qrMismatch
      ? 'low'
      : (qrMatched || (best.score >= 8 && !distinctAlt) ? 'high' : 'low');
    return {
      amount: best.val,
      amountConfidence,
      ambiguous: !qrMatched && Boolean(distinctAlt),
      qrMatched,
      qrMismatch,
      qrAmount,
      candidates: [...new Set(candidates.map(c => c.val))].slice(0, 4)
    };
  }

  if (qrAmount !== null) {
    return {
      amount: null,
      amountConfidence: 'none',
      ambiguous: false,
      qrMatched: false,
      qrMismatch: false,
      qrAmount,
      candidates: [qrAmount]
    };
  }

  return {
    amount: null,
    amountConfidence: 'none',
    ambiguous: false,
    qrMatched: false,
    qrMismatch: false,
    qrAmount: null,
    candidates: []
  };
}

function parseDateFromChunk(chunk) {
  const thMonthNames = Object.keys(TH_MONTHS).sort((a, b) => b.length - a.length).map(k => k.replace(/\./g, '\\.?')).join('|');
  const thRe = new RegExp(`(\\d{1,2})\\s*(${thMonthNames})\\s*(\\d{2,4})`, 'i');
  const thMatch = chunk.match(thRe);
  if (thMatch) {
    const d = Number(thMatch[1]);
    const rawM = thMatch[2].replace(/\s+/g, '');
    const mKey = Object.keys(TH_MONTHS).find(k => k.replace(/\./g, '') === rawM.replace(/\./g, ''));
    const y = toCeYear(thMatch[3]);
    if (mKey) return validYmd(y, TH_MONTHS[mKey], d);
  }

  const enMonthNames = Object.keys(EN_MONTHS).sort((a, b) => b.length - a.length).join('|');
  const enRe = new RegExp(`(\\d{1,2})\\s+(${enMonthNames})\\s+(\\d{2,4})`, 'i');
  const enMatch = chunk.match(enRe);
  if (enMatch) {
    const d = Number(enMatch[1]);
    const m = EN_MONTHS[enMatch[2].toLowerCase()];
    const y = toCeYear(enMatch[3]);
    if (m) return validYmd(y, m, d);
  }

  const isoMatch = chunk.match(/\b(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})\b/);
  if (isoMatch) {
    return validYmd(toCeYear(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  const numMatch = chunk.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/);
  if (numMatch) {
    return validYmd(toCeYear(numMatch[3]), Number(numMatch[2]), Number(numMatch[1]));
  }
  return null;
}

function parseTimeFromChunk(chunk) {
  const m = chunk.match(/(?:^|[\s\-,])([01Oo|lI]?[\dOo|lI]|2[0-3Oo|lI])[:.]([0-5Oo|lI][\dOo|lI])(?::[0-5]\d)?\s*(?:น\.?|hrs?)?\s*(am|pm)?\b/im);
  if (!m) return null;
  if (!/\d.*\d/.test(`${m[1]}${m[2]}`)) return null;
  let hh = Number(normalizeOcrDigits(m[1]));
  const mm = normalizeOcrDigits(m[2]);
  if (!Number.isInteger(hh) || !/^\d{2}$/.test(mm) || Number(mm) > 59) return null;
  const meridiem = (m[3] || '').toLowerCase();
  if (meridiem === 'pm' && hh < 12) hh += 12;
  else if (meridiem === 'am' && hh === 12) hh = 0;
  if (hh < 0 || hh > 23) return null;
  return `${pad2(hh)}:${mm}`;
}

function extractDateTime(lines) {
  const arr = Array.isArray(lines) ? lines : String(lines || '').split(/\r?\n/);
  const txDateHint = /วันที่ทำรายการ|วันเวลาที่ทำรายการ|โอนสำเร็จ|ทำรายการสำเร็จ|ชำระเงินสำเร็จ|date|time|สำเร็จ/i;
  const secondaryHint = /ครบกำหนด|\bdue(?:\s*date)?\b|\bexp(?:ir(?:y|es|ed|ation))?\b|valid\s*(?:until|thru)|หมดอายุ/i;

  const isSecondaryLine = (line, i) => {
    if (secondaryHint.test(line)) return true;
    if (i > 0 && secondaryHint.test(arr[i - 1]) && !parseDateFromChunk(arr[i - 1]) && !txDateHint.test(line)) {
      return true;
    }
    return false;
  };

  let date = null;
  let time = null;
  const primaryLines = [];

  // Priority pass: header/labeled transaction lines first
  for (let i = 0; i < arr.length; i++) {
    const line = arr[i];
    if (isSecondaryLine(line, i)) continue;
    primaryLines.push(line);
    if (i < 6 || txDateHint.test(line) || (i > 0 && txDateHint.test(arr[i - 1]))) {
      if (!date) date = parseDateFromChunk(line);
      if (!time) time = parseTimeFromChunk(line);
    }
  }

  // Fallback pass: only scan non-due/non-expiry lines so a due/expiry date is never misread as tx date
  const fallbackJoined = primaryLines.join('\n');
  if (!date) date = parseDateFromChunk(fallbackJoined);
  if (!time) time = parseTimeFromChunk(fallbackJoined);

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
const SLIP_SKIP_LINE_RE = /^(?:k\+|kbank|scb|krungthai|ktb|bbl|bay|krungsri|ttb|gsb|kept|promptpay|พร้อมเพย์|โอนเงินสำเร็จ|ทำรายการสำเร็จ|จ่ายบิลสำเร็จ|ชำระเงินสำเร็จ|สำเร็จ|successful|completed|จาก|from|เลขที่รายการ|เลขที่อ้างอิง|เลขอ้างอิง|รหัสอ้างอิง|ref|fee|ค่าธรรมเนียม|จำนวน|amount|ยอด|สแกนเพื่อตรวจสอบ|สแกน|ตรวจสอบสลิป|verify|qr)/i;
const SLIP_MASKED_ACCT_RE = /^[oOxX\d*\-.\s]{5,}$/;
const SLIP_BANK_LINE_RE = /^(?:ธ\.|ธนาคาร|krungsri|kbank|กสิกร|scb|ไทยพาณิชย์|กรุงไทย|bbl|กรุงเทพ|ttb|gsb|promptpay|พร้อมเพย์)/i;
const STRONG_MEMO_LABEL_RE = /(?:บัน\s*ทึก\s*ช่วย\s*จำ|ช่วย\s*จำ|หมาย\s*เหตุ|บันทึก(?=\s*[:\-])|\bmemos?\b|\bnotes?\b|\bremarks?\b|\bcomments?\b)/i;
const MEMO_LABEL_RE = /(?:บัน\s*ทึก\s*ช่วย\s*จำ|ช่วย\s*จำ|หมาย\s*เหตุ|ราย\s*ละเอียด(?:เพิ่มเติม|การโอน)?|ข้อ\s*ความ(?:เพิ่มเติม)?|บันทึก(?=\s*[:\-])|\bmemos?\b|\bnotes?\b|\bremarks?\b|\bcomments?\b)/i;
const FROM_LABEL_RE = /(?:^|\s)(?:จากบัญชี|จาก|ผู้โอน|\bfrom\b|\bsender\b)(?=\s*[:\-]?|\s|$)/i;
const TO_LABEL_RE = /(?:ไปยังบัญชี|ไปยัง|ถึง|ผู้รับเงิน|ผู้รับโอน|ชื่อร้าน|ร้านค้า|\bto\b|\bmerchant\b|\bbiller\b|\bpaid to\b)/i;
const QR_VERIFY_LINE_RE = /(?:สแกนเพื่อตรวจสอบ|สแกน\s*qr|ตรวจสอบสลิป|\bverify\b)/i;

function detectBankInText(text) {
  const s = normalizeThaiText(text || '');
  for (const b of BANK_PATTERNS) {
    if (b.re.test(s)) return b.name;
  }
  return '';
}

function balanceTrailingDelimiters(s) {
  let out = s;
  while (out.endsWith(')')) {
    const opens = (out.match(/\(/g) || []).length;
    const closes = (out.match(/\)/g) || []).length;
    if (closes > opens) out = out.slice(0, -1).trimEnd();
    else break;
  }
  while (out.endsWith(']')) {
    const opens = (out.match(/\[/g) || []).length;
    const closes = (out.match(/\]/g) || []).length;
    if (closes > opens) out = out.slice(0, -1).trimEnd();
    else break;
  }
  return out;
}

function stripSlipArtifacts(text) {
  let out = normalizeThaiText(text)
    .replace(INLINE_WATERMARK_RE, ' ')
    .replace(/^[\s•·|©®™*#@\[\]()<>\\/_:\-–—=+~"']+/, '')
    .replace(/^[๐-๙]\s+(?=[A-Za-zก-๙])/, '')
    .replace(/^[a-z][A-Z]\s+(?=[A-Zก-๙])/, '')
    .replace(/^[oOcCqQ]\s+(?=[A-Zก-๙])/, '')
    .replace(/[\s•·|©®™<>\\/_=+~"']+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  out = balanceTrailingDelimiters(out);
  return out.replace(/^[\s()[\]]+$/, '').trim();
}

function isLikelyQrOrArtifactNoise(line) {
  const raw = normalizeThaiText(line).trim();
  if (!raw) return true;
  if (QR_VERIFY_LINE_RE.test(raw)) return true;
  const opens = (raw.match(/\[/g) || []).length;
  const closes = (raw.match(/\]/g) || []).length;
  if (opens !== closes) return true;
  if (/[£¥§«»©®™]/.test(raw)) return true;
  if (/[ก-๙]\d+[ก-๙]|[ก-๙]:[ก-๙]|[ก-๙][A-Z]{2,}|[A-Za-z]\][A-Za-zก-๙]/.test(raw)) return true;
  const spacedFragments = raw.split(/\s+/).filter(Boolean);
  if (spacedFragments.length >= 4 && spacedFragments.filter(w => w.length <= 2).length >= 3) return true;
  if (raw.replace(/[^\p{L}\p{N}]/gu, '').length <= 2 && /[.=[\]]$/.test(raw)) return true;
  return false;
}

function isUsefulCandidateLine(line) {
  const cleaned = stripSlipArtifacts(line);
  if (!cleaned) return false;
  if (SLIP_WATERMARK_RE.test(cleaned)) return false;
  if (SLIP_SKIP_LINE_RE.test(cleaned)) return false;
  if (SLIP_BANK_LINE_RE.test(cleaned)) return false;
  if (SLIP_MASKED_ACCT_RE.test(cleaned) && /[xX*]|\d{4,}/.test(cleaned)) return false;
  if (/^[A-Za-z0-9\-_]{12,}$/.test(cleaned) && /\d/.test(cleaned)) return false;
  if (/^\d[\d,.]*(?:\s*(?:บาท|thb|฿))?$/i.test(cleaned)) return false;
  if (cleaned.replace(/[^\p{L}\p{N}]/gu, '').length < 1) return false;
  return true;
}

function isMaskedAccountLine(line) {
  const c = stripSlipArtifacts(line);
  return Boolean(c && SLIP_MASKED_ACCT_RE.test(c) && (/[xX*]/.test(c) || /\d{3,}[-]\d{2,}/.test(c)));
}

function formatMaskedAccount(line) {
  return stripSlipArtifacts(line)
    .replace(/^(?:0[Oo]|[Oo])(?=XX)/i, '0')
    .slice(0, 32);
}

function extractPartiesAndBanks(lines) {
  let bank = '';
  let sender = '';
  let senderBank = '';
  let senderAccount = '';
  let recipient = '';
  let recipientBank = '';
  let recipientAccount = '';

  const allBanks = [];
  for (const l of lines) {
    const b = detectBankInText(l);
    if (b) allBanks.push(b);
  }
  bank = allBanks[0] || '';

  const fromIdx = lines.findIndex(l => FROM_LABEL_RE.test(l) && !TO_LABEL_RE.test(l) && !MEMO_LABEL_RE.test(l));
  const toIdx = lines.findIndex(l => TO_LABEL_RE.test(l) && !MEMO_LABEL_RE.test(l));

  if (fromIdx >= 0) {
    const m = lines[fromIdx].match(FROM_LABEL_RE);
    const tail = stripSlipArtifacts(m ? lines[fromIdx].slice(m.index + m[0].length) : '');
    if (tail && isUsefulCandidateLine(tail) && !TO_LABEL_RE.test(tail)) {
      sender = tail;
    }
    const endBound = toIdx > fromIdx ? toIdx : Math.min(lines.length, fromIdx + 4);
    for (let j = fromIdx + 1; j < endBound; j++) {
      if (!sender && isUsefulCandidateLine(lines[j]) && !MEMO_LABEL_RE.test(lines[j])) {
        sender = stripSlipArtifacts(lines[j]);
      } else if (!senderBank) {
        const b = detectBankInText(lines[j]);
        if (b) senderBank = b;
      }
      if (!senderAccount && isMaskedAccountLine(lines[j])) {
        senderAccount = formatMaskedAccount(lines[j]);
      }
    }
  }

  if (toIdx >= 0) {
    const m = lines[toIdx].match(TO_LABEL_RE);
    const tail = stripSlipArtifacts(m ? lines[toIdx].slice(m.index + m[0].length) : '');
    if (tail && !SLIP_SKIP_LINE_RE.test(tail) && !SLIP_BANK_LINE_RE.test(tail) && !isMaskedAccountLine(tail)) {
      recipient = tail;
    }
    for (let j = toIdx + 1; j <= Math.min(lines.length - 1, toIdx + 4); j++) {
      if (!recipient && isUsefulCandidateLine(lines[j]) && !MEMO_LABEL_RE.test(lines[j])) {
        recipient = stripSlipArtifacts(lines[j]);
      } else if (!recipientBank) {
        const b = detectBankInText(lines[j]);
        if (b) recipientBank = b;
      }
      if (!recipientAccount && isMaskedAccountLine(lines[j])) {
        recipientAccount = formatMaskedAccount(lines[j]);
      }
    }
    if (!recipientBank && (recipient || lines[toIdx])) {
      recipientBank = detectBankInText(recipient) || detectBankInText(lines[toIdx]);
    }
  }

  // Fallback: K+ / bank slips with 2 masked accounts and no explicit "จาก/ไปยัง" labels
  const maskedIndices = [];
  for (let i = 0; i < lines.length; i++) {
    if (isMaskedAccountLine(lines[i])) maskedIndices.push(i);
  }
  if (maskedIndices.length >= 2) {
    if (!sender) {
      for (let j = maskedIndices[0] - 1; j >= Math.max(0, maskedIndices[0] - 3); j--) {
        if (isUsefulCandidateLine(lines[j]) && !MEMO_LABEL_RE.test(lines[j]) && !parseDateFromChunk(lines[j])) {
          sender = stripSlipArtifacts(lines[j]);
          break;
        }
      }
      for (let j = Math.max(0, maskedIndices[0] - 2); j <= maskedIndices[0]; j++) {
        const b = detectBankInText(lines[j]);
        if (b) { senderBank = senderBank || b; break; }
      }
      senderAccount = senderAccount || formatMaskedAccount(lines[maskedIndices[0]]);
    }
    if (!recipient) {
      const secondAcctIdx = maskedIndices[1];
      for (let j = secondAcctIdx - 1; j >= Math.max(0, maskedIndices[0] + 1); j--) {
        if (isUsefulCandidateLine(lines[j]) && !MEMO_LABEL_RE.test(lines[j])) {
          recipient = stripSlipArtifacts(lines[j]);
          break;
        }
      }
      for (let j = Math.max(maskedIndices[0] + 1, secondAcctIdx - 2); j <= secondAcctIdx; j++) {
        const b = detectBankInText(lines[j]);
        if (b) { recipientBank = recipientBank || b; break; }
      }
      recipientAccount = recipientAccount || formatMaskedAccount(lines[secondAcctIdx]);
    }
  }

  if (!recipient) {
    const shopHit = lines.find(l => {
      const c = stripSlipArtifacts(l);
      return /(?:7-?eleven|cp\s*all|grab|lineman|line\s*man|shopee|lazada|amazon|starbucks|cafe|coffee|lotus|big\s*c|makro|tops|central|foodpanda|robinhood|bts|mrt|ptt|bangchak|shell|true|ais|dtac|บริษัท|ร้าน|หจก|บจก)/i.test(c)
        && !SLIP_SKIP_LINE_RE.test(c)
        && !MEMO_LABEL_RE.test(c);
    });
    if (shopHit) recipient = stripSlipArtifacts(shopHit);
  }

  return {
    bank,
    sender: sender.replace(/\s{2,}/g, ' ').slice(0, 80),
    senderBank: senderBank || '',
    senderAccount: senderAccount.slice(0, 32),
    recipient: recipient.replace(/\s{2,}/g, ' ').slice(0, 80),
    recipientBank: recipientBank || '',
    recipientAccount: recipientAccount.slice(0, 32)
  };
}

function extractNote(rawLines) {
  const lines = (rawLines || []).map(l => normalizeThaiText(l).trim()).filter(Boolean);
  let note = '';

  const strongMemoIdx = lines.findIndex(l => STRONG_MEMO_LABEL_RE.test(l));
  const memoIdx = strongMemoIdx >= 0 ? strongMemoIdx : lines.findIndex(l => MEMO_LABEL_RE.test(l));
  if (memoIdx >= 0) {
    const activeMemoRe = strongMemoIdx >= 0 ? STRONG_MEMO_LABEL_RE : MEMO_LABEL_RE;
    const match = lines[memoIdx].match(activeMemoRe);
    const afterLabel = match ? lines[memoIdx].slice(match.index + match[0].length) : '';
    const inline = stripSlipArtifacts(afterLabel);
    if (inline && !SLIP_SKIP_LINE_RE.test(inline) && !SLIP_WATERMARK_RE.test(inline) && !isLikelyQrOrArtifactNoise(inline)) {
      note = inline;
      const cont = lines[memoIdx + 1];
      if (
        cont
        && isUsefulCandidateLine(cont)
        && !TO_LABEL_RE.test(cont)
        && !MEMO_LABEL_RE.test(cont)
        && !isLikelyQrOrArtifactNoise(cont)
      ) {
        const cleanedCont = stripSlipArtifacts(cont);
        if (cleanedCont && cleanedCont.length >= 3 && cleanedCont.length <= 60) {
          note = `${note} ${cleanedCont}`.trim();
        }
      }
    } else {
      for (let j = memoIdx + 1; j <= Math.min(lines.length - 1, memoIdx + 3); j++) {
        if (!isUsefulCandidateLine(lines[j])) continue;
        if (TO_LABEL_RE.test(lines[j]) || isLikelyQrOrArtifactNoise(lines[j])) continue;
        note = stripSlipArtifacts(lines[j]);
        break;
      }
    }
  }

  return note.replace(/\s{2,}/g, ' ').slice(0, 120);
}

export function parseSlipText(rawText, options = {}) {
  const rawQr = options?.qr || null;
  const qr = rawQr?.valid ? rawQr : null;
  const imageQuality = options?.imageQuality || null;
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map(l => normalizeThaiText(l).trim())
    .filter(Boolean);

  const fee = extractFee(lines);
  const ocrRef = extractTransactionRef(lines);
  const qrRefMismatch = Boolean(ocrRef && qr?.ref && ocrRef.toUpperCase() !== qr.ref.toUpperCase());
  const transactionRef = ocrRef || qr?.ref || '';
  const amountInfo = extractAmount(lines, qr);
  const amount = amountInfo.amount;
  const { date, time, detectedDate, detectedTime, dateConfidence, timeConfidence } = extractDateTime(lines);
  const parties = extractPartiesAndBanks(lines);
  const note = extractNote(lines);
  const merchant = parties.recipient || qr?.merchant || '';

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
  const reviewReasons = [];
  if (rawQr && !rawQr.valid && rawQr.invalidReason === 'crc_mismatch') {
    warnings.push('QR บนสลิปมี checksum ไม่ถูกต้อง — ระบบไม่นำยอดจาก QR มาใช้ยืนยัน กรุณาตรวจสอบตัวเลขเอง');
    reviewReasons.push('qr_crc_invalid');
  }
  if (qr?.currency && qr.currency !== '764') {
    warnings.push(`พบสกุลเงินใน QR ไม่ใช่ THB (รหัส ${qr.currency}) กรุณาตรวจสอบยอดเงิน`);
    reviewReasons.push('qr_non_thb');
  }
  if (imageQuality?.isBlurry) {
    warnings.push('ภาพอาจเบลอหรือความคมชัดต่ำ — กรุณาตรวจสอบยอดเงินและวันที่ก่อนบันทึก');
    reviewReasons.push('image_blurry');
  }
  if (imageQuality?.isOverexposed) {
    warnings.push('ภาพสว่างเกินไปบางส่วน — กรุณาตรวจสอบตัวเลขที่อ่านได้');
    reviewReasons.push('image_overexposed');
  } else if (imageQuality?.lowContrast) {
    warnings.push('ภาพมีคอนทราสต์ต่ำ — กรุณาตรวจสอบความถูกต้องก่อนบันทึก');
    reviewReasons.push('image_low_contrast');
  }

  if (amount === null && amountInfo.qrAmount !== null) {
    warnings.push(`ไม่พบตัวเลขยอดเงินจากข้อความ แต่พบยอด ${amountInfo.qrAmount.toFixed(2)} บาท จาก QR — กรุณาตรวจสอบก่อนกรอก`);
    reviewReasons.push('amount_missing_ocr');
  } else if (amount === null) {
    warnings.push('ไม่พบยอดเงินที่ชัดเจน กรุณากรอกด้วยตนเอง');
    reviewReasons.push('amount_missing');
  } else if (amountInfo.qrMismatch) {
    warnings.push(`ยอดเงินที่อ่านได้ (${amount}) ไม่ตรงกับยอดใน QR (${amountInfo.qrAmount}) กรุณาตรวจสอบ`);
    reviewReasons.push('amount_qr_mismatch');
  } else if (amountInfo.ambiguous) {
    warnings.push('พบตัวเลขหลายยอดใกล้เคียงกัน กรุณาตรวจสอบยอดเงิน');
    reviewReasons.push('amount_ambiguous');
  } else if (amountInfo.amountConfidence === 'low') {
    warnings.push('ความมั่นใจของยอดเงินต่ำ กรุณาตรวจสอบอีกครั้ง');
    reviewReasons.push('amount_low_confidence');
  }
  if (qrRefMismatch) {
    warnings.push('เลขอ้างอิงจากข้อความไม่ตรงกับ QR — กรุณาตรวจสอบรายการ');
    reviewReasons.push('ref_qr_mismatch');
  }
  if (!detectedDate) {
    warnings.push('ไม่พบวันที่บนสลิป (แสดงวันที่วันนี้ให้ชั่วคราว)');
    reviewReasons.push('date_missing');
  }
  if (!detectedTime) warnings.push('ไม่พบเวลาบนสลิป (แสดงเวลาปัจจุบันให้ชั่วคราว)');
  if (!merchant) {
    warnings.push('ไม่พบชื่อร้านค้า/ผู้รับเงิน');
    reviewReasons.push('merchant_missing');
  }

  const qualityDegraded = Boolean(imageQuality?.isBlurry || imageQuality?.isOverexposed || imageQuality?.lowContrast);
  const overall = amountInfo.amountConfidence === 'high'
    && detectedDate
    && merchant
    && !amountInfo.qrMismatch
    && !qrRefMismatch
    && !qualityDegraded
    ? 'high'
    : (amount !== null ? 'low' : 'none');

  const confidence = {
    amount: amountInfo.amountConfidence,
    date: dateConfidence,
    time: timeConfidence,
    merchant: merchant ? (parties.recipient ? 'high' : 'low') : 'none',
    sender: parties.sender ? 'high' : 'none',
    note: note ? 'high' : 'none',
    bank: parties.bank ? 'high' : 'none',
    fee: fee !== null ? 'high' : 'none',
    transactionRef: qrRefMismatch ? 'low' : (transactionRef ? 'high' : 'none'),
    category: categorySource === 'note' || categorySource === 'merchant' ? 'high' : (categorySource === 'text' ? 'low' : 'none'),
    overall
  };

  return {
    amount,
    amountCandidates: amountInfo.candidates,
    qrAmount: amountInfo.qrAmount,
    qrMatched: amountInfo.qrMatched,
    qrMismatch: amountInfo.qrMismatch,
    qrRefMismatch,
    fee,
    transactionRef,
    bank: parties.bank,
    sender: parties.sender,
    senderBank: parties.senderBank,
    senderAccount: parties.senderAccount,
    recipient: parties.recipient,
    recipientBank: parties.recipientBank,
    recipientAccount: parties.recipientAccount,
    date,
    time,
    detectedDate,
    detectedTime,
    merchant,
    note,
    category,
    confidence,
    imageQuality,
    needsReview: overall !== 'high' || reviewReasons.length > 0,
    reviewReasons,
    warnings,
    rawText: lines.join('\n').slice(0, 1200)
  };
}
