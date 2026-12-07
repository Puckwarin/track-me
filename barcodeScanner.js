// Pure JS, zero-dependency 1D Barcode Decoder (EAN-13, UPC-A, EAN-8) via Canvas
// ออกแบบเพื่อรองรับ iOS Safari / Firefox / เบราว์เซอร์ที่ไม่มี window.BarcodeDetector

const EAN_PATTERNS = {
  L: [
    [3, 2, 1, 1], // 0
    [2, 2, 2, 1], // 1
    [2, 1, 2, 2], // 2
    [1, 4, 1, 1], // 3
    [1, 1, 3, 2], // 4
    [1, 2, 3, 1], // 5
    [1, 1, 1, 4], // 6
    [1, 3, 1, 2], // 7
    [1, 2, 1, 3], // 8
    [3, 1, 1, 2]  // 9
  ],
  G: [
    [1, 1, 2, 3], // 0
    [1, 2, 2, 2], // 1
    [2, 2, 1, 2], // 2
    [1, 1, 4, 1], // 3
    [2, 3, 1, 1], // 4
    [1, 3, 2, 1], // 5
    [4, 1, 1, 1], // 6
    [2, 1, 3, 1], // 7
    [3, 1, 2, 1], // 8
    [2, 1, 1, 3]  // 9
  ],
  R: [
    [3, 2, 1, 1], // 0
    [2, 2, 2, 1], // 1
    [2, 1, 2, 2], // 2
    [1, 4, 1, 1], // 3
    [1, 1, 3, 2], // 4
    [1, 2, 3, 1], // 5
    [1, 1, 1, 4], // 6
    [1, 3, 1, 2], // 7
    [1, 2, 1, 3], // 8
    [3, 1, 1, 2]  // 9
  ]
};

const PARITY_MAP = {
  LLLLLL: '0',
  LLGLGG: '1',
  LLGGLG: '2',
  LLGGGL: '3',
  LGLLGG: '4',
  LGGLLG: '5',
  LGGGLL: '6',
  LGLGLG: '7',
  LGLGGL: '8',
  LGGLGL: '9'
};

export function isValidEanCheckDigit(digits) {
  if (!/^(?:\d{8}|\d{13})$/.test(digits)) return false;
  const arr = digits.split('').map(Number);
  const len = arr.length;
  let sum = 0;
  if (len === 13) {
    for (let i = 0; i < 12; i++) sum += arr[i] * (i % 2 === 0 ? 1 : 3);
  } else {
    for (let i = 0; i < 7; i++) sum += arr[i] * (i % 2 === 0 ? 3 : 1);
  }
  const check = (10 - (sum % 10)) % 10;
  return check === arr[len - 1];
}

function matchDigitRun(runs, offset, tables) {
  const r0 = runs[offset];
  const r1 = runs[offset + 1];
  const r2 = runs[offset + 2];
  const r3 = runs[offset + 3];
  const total = r0 + r1 + r2 + r3;
  if (!total || total <= 0) return null;

  const scale = 7 / total;
  const n0 = r0 * scale;
  const n1 = r1 * scale;
  const n2 = r2 * scale;
  const n3 = r3 * scale;

  let best = null;
  for (const kind of tables) {
    const patterns = EAN_PATTERNS[kind];
    for (let d = 0; d < 10; d++) {
      const p = patterns[d];
      const maxDev = Math.max(
        Math.abs(n0 - p[0]),
        Math.abs(n1 - p[1]),
        Math.abs(n2 - p[2]),
        Math.abs(n3 - p[3])
      );
      // Edge-to-edge normalized delta helps resist ink bleed / uneven bar/space dilation
      const e1 = Math.abs((n0 + n1) - (p[0] + p[1]));
      const e2 = Math.abs((n1 + n2) - (p[1] + p[2]));
      const score = maxDev * 0.65 + (e1 + e2) * 0.5 + (
        Math.abs(n0 - p[0]) + Math.abs(n1 - p[1]) + Math.abs(n2 - p[2]) + Math.abs(n3 - p[3])
      ) * 0.25;
      if (!best || score < best.score) {
        best = { digit: d, kind, score, maxDev, edgeErr: e1 + e2 };
      }
    }
  }
  if (!best || best.maxDev > 1.35 || best.edgeErr > 1.65) return null;
  return best;
}

function guardLooksValid(guardRuns, expectedModuleWidth) {
  if (!expectedModuleWidth || expectedModuleWidth <= 0) return false;
  for (let i = 0; i < guardRuns.length; i++) {
    const ratio = guardRuns[i] / expectedModuleWidth;
    if (ratio < 0.35 || ratio > 2.25) return false;
  }
  return true;
}

function tryDecodeEan13At(runs, startIdx) {
  if (startIdx + 59 > runs.length) return null;
  // Quiet zone check on left if there is a preceding white bar (startIdx > 0)
  const gStart = runs[startIdx] + runs[startIdx + 1] + runs[startIdx + 2];
  const gCenter = runs[startIdx + 27] + runs[startIdx + 28] + runs[startIdx + 29] + runs[startIdx + 30] + runs[startIdx + 31];
  const gEnd = runs[startIdx + 56] + runs[startIdx + 57] + runs[startIdx + 58];
  const totalWidth = runs.slice(startIdx, startIdx + 59).reduce((a, b) => a + b, 0);
  const mod = totalWidth / 95;
  if (mod < 0.75) return null;

  if (!guardLooksValid([runs[startIdx], runs[startIdx + 1], runs[startIdx + 2]], mod)) return null;
  if (!guardLooksValid([runs[startIdx + 27], runs[startIdx + 28], runs[startIdx + 29], runs[startIdx + 30], runs[startIdx + 31]], mod)) return null;
  if (!guardLooksValid([runs[startIdx + 56], runs[startIdx + 57], runs[startIdx + 58]], mod)) return null;
  if (gStart > mod * 5.2 || gCenter > mod * 8.2 || gEnd > mod * 5.2) return null;

  let parity = '';
  const digits = [];
  let totalScore = 0;

  for (let i = 0; i < 6; i++) {
    const off = startIdx + 3 + i * 4;
    const w = runs[off] + runs[off + 1] + runs[off + 2] + runs[off + 3];
    if (w < mod * 4.2 || w > mod * 10.5) return null;
    const hit = matchDigitRun(runs, off, ['L', 'G']);
    if (!hit) return null;
    parity += hit.kind;
    digits.push(hit.digit);
    totalScore += hit.score;
  }

  const firstDigit = PARITY_MAP[parity];
  if (firstDigit === undefined) return null;

  for (let i = 0; i < 6; i++) {
    const off = startIdx + 32 + i * 4;
    const w = runs[off] + runs[off + 1] + runs[off + 2] + runs[off + 3];
    if (w < mod * 4.2 || w > mod * 10.5) return null;
    const hit = matchDigitRun(runs, off, ['R']);
    if (!hit) return null;
    digits.push(hit.digit);
    totalScore += hit.score;
  }

  const code = firstDigit + digits.join('');
  if (!isValidEanCheckDigit(code)) return null;
  return { code, format: 'ean_13', score: totalScore };
}

function tryDecodeEan8At(runs, startIdx) {
  if (startIdx + 43 > runs.length) return null;
  const totalWidth = runs.slice(startIdx, startIdx + 43).reduce((a, b) => a + b, 0);
  const mod = totalWidth / 67;
  if (mod < 0.75) return null;

  if (!guardLooksValid([runs[startIdx], runs[startIdx + 1], runs[startIdx + 2]], mod)) return null;
  if (!guardLooksValid([runs[startIdx + 19], runs[startIdx + 20], runs[startIdx + 21], runs[startIdx + 22], runs[startIdx + 23]], mod)) return null;
  if (!guardLooksValid([runs[startIdx + 40], runs[startIdx + 41], runs[startIdx + 42]], mod)) return null;

  const digits = [];
  let totalScore = 0;
  for (let i = 0; i < 4; i++) {
    const off = startIdx + 3 + i * 4;
    const w = runs[off] + runs[off + 1] + runs[off + 2] + runs[off + 3];
    if (w < mod * 4.2 || w > mod * 10.5) return null;
    const hit = matchDigitRun(runs, off, ['L']);
    if (!hit) return null;
    digits.push(hit.digit);
    totalScore += hit.score;
  }
  for (let i = 0; i < 4; i++) {
    const off = startIdx + 24 + i * 4;
    const w = runs[off] + runs[off + 1] + runs[off + 2] + runs[off + 3];
    if (w < mod * 4.2 || w > mod * 10.5) return null;
    const hit = matchDigitRun(runs, off, ['R']);
    if (!hit) return null;
    digits.push(hit.digit);
    totalScore += hit.score;
  }
  const code = digits.join('');
  if (!isValidEanCheckDigit(code)) return null;
  return { code, format: 'ean_8', score: totalScore };
}

function encodeRunsFromBinary(bits) {
  const runs = [];
  const colors = [];
  let cur = bits[0] ? 1 : 0;
  let len = 1;
  for (let i = 1; i < bits.length; i++) {
    const b = bits[i] ? 1 : 0;
    if (b === cur) {
      len++;
    } else {
      runs.push(len);
      colors.push(cur);
      cur = b;
      len = 1;
    }
  }
  runs.push(len);
  colors.push(cur);
  return { runs, colors };
}

function binarizeAdaptive(luma, bias = 0.96) {
  const n = luma.length;
  const bits = new Uint8Array(n);
  const win = Math.max(16, Math.min(80, Math.round(n / 10)));
  const half = Math.floor(win / 2);
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + luma[i];

  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - half);
    const b = Math.min(n, i + half + 1);
    const mean = (prefix[b] - prefix[a]) / (b - a);
    // Dark bar = 1 when luminance falls below weighted local mean
    bits[i] = luma[i] < mean * bias ? 1 : 0;
  }
  return bits;
}

function binarizeGlobalMidpoint(luma) {
  let min = 255;
  let max = 0;
  for (let i = 0; i < luma.length; i++) {
    if (luma[i] < min) min = luma[i];
    if (luma[i] > max) max = luma[i];
  }
  if (max - min < 24) return null;
  const thresh = (min + max) * 0.5;
  const bits = new Uint8Array(luma.length);
  for (let i = 0; i < luma.length; i++) {
    bits[i] = luma[i] < thresh ? 1 : 0;
  }
  return bits;
}

function decodeBits(bits) {
  const { runs, colors } = encodeRunsFromBinary(bits);
  if (runs.length < 43) return null;

  let best = null;
  for (let i = 0; i < runs.length; i++) {
    if (colors[i] !== 1) continue; // Start guard must begin on a black bar
    const e13 = tryDecodeEan13At(runs, i);
    if (e13 && (!best || e13.score < best.score)) best = e13;
    const e8 = tryDecodeEan8At(runs, i);
    if (e8 && (!best || e8.score < best.score)) best = e8;
  }
  return best;
}

/**
 * ถอดรหัสบาร์โค้ด EAN-13 / UPC-A / EAN-8 จากแถวค่าความสว่าง (0..255)
 * รองรับทั้งทิศทางปกติและกลับหัว (180°)
 */
export function decodeEanFromScanline(lumaRow) {
  if (!lumaRow || lumaRow.length < 67) return null;
  const forward = lumaRow instanceof Float32Array || lumaRow instanceof Uint8Array || Array.isArray(lumaRow)
    ? lumaRow
    : Array.from(lumaRow);

  const tryPass = arr => {
    for (const bias of [0.96, 0.9, 1.01]) {
      const hit = decodeBits(binarizeAdaptive(arr, bias));
      if (hit) return hit;
    }
    const globalBits = binarizeGlobalMidpoint(arr);
    if (globalBits) {
      const hit = decodeBits(globalBits);
      if (hit) return hit;
    }
    return null;
  };

  const direct = tryPass(forward);
  if (direct) return direct;

  // รองรับภาพถ่ายกลับหัว 180°
  const reversed = new Float32Array(forward.length);
  for (let i = 0, n = forward.length; i < n; i++) {
    reversed[i] = forward[n - 1 - i];
  }
  return tryPass(reversed);
}

function extractBandLuma(data, width, height, { axis = 'x', pos, bandRadius = 1 }) {
  if (axis === 'x') {
    const out = new Float32Array(width);
    const y0 = Math.max(0, pos - bandRadius);
    const y1 = Math.min(height - 1, pos + bandRadius);
    const count = y1 - y0 + 1;
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let y = y0; y <= y1; y++) {
        const idx = (y * width + x) * 4;
        sum += data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
      }
      out[x] = sum / count;
    }
    return out;
  }

  const out = new Float32Array(height);
  const x0 = Math.max(0, pos - bandRadius);
  const x1 = Math.min(width - 1, pos + bandRadius);
  const count = x1 - x0 + 1;
  for (let y = 0; y < height; y++) {
    let sum = 0;
    for (let x = x0; x <= x1; x++) {
      const idx = (y * width + x) * 4;
      sum += data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
    }
    out[y] = sum / count;
  }
  return out;
}

/**
 * สแกนบาร์โค้ด EAN-13 / UPC-A / EAN-8 จาก ImageData ทั้งแนวนอน (0°/180°) และแนวตั้ง (90°/270°)
 * ใช้คะแนนเสียงข้างมากจากหลายแถว/คอลัมน์ หรือคะแนนความมั่นใจสูง เพื่อป้องกันผลลัพธ์หลอก
 */
export function decodeBarcodeFromImageData(imageData) {
  if (!imageData?.data || !imageData.width || !imageData.height) return null;
  const { data, width, height } = imageData;
  const hits = new Map();

  const recordHit = hit => {
    if (!hit) return null;
    const prev = hits.get(hit.code) || { count: 0, bestScore: Infinity, format: hit.format };
    prev.count += 1;
    prev.bestScore = Math.min(prev.bestScore, hit.score);
    hits.set(hit.code, prev);
    // ได้ 2 แนวที่ตรงกัน + check digit ถูก = ยืนยันทันที
    if (prev.count >= 2) return hit.code;
    return null;
  };

  // สุ่มตรวจ 27 แนวแนวนอน (เน้นกลางภาพและกระจายทั่วภาพ) และ 19 แนวแนวตั้ง
  const hSteps = 27;
  for (let i = 0; i < hSteps; i++) {
    const frac = 0.08 + (0.84 * i) / (hSteps - 1);
    const y = Math.min(height - 1, Math.max(0, Math.round(height * frac)));
    const row = extractBandLuma(data, width, height, { axis: 'x', pos: y, bandRadius: 1 });
    const confirmed = recordHit(decodeEanFromScanline(row));
    if (confirmed) return confirmed;
  }

  const vSteps = 19;
  for (let i = 0; i < vSteps; i++) {
    const frac = 0.1 + (0.8 * i) / (vSteps - 1);
    const x = Math.min(width - 1, Math.max(0, Math.round(width * frac)));
    const col = extractBandLuma(data, width, height, { axis: 'y', pos: x, bandRadius: 1 });
    const confirmed = recordHit(decodeEanFromScanline(col));
    if (confirmed) return confirmed;
  }

  // หากเจอเพียง 1 แนวที่ check digit + pattern แม่นมาก (score < 4.5) ให้คืนค่าได้
  let fallback = null;
  for (const [code, meta] of hits.entries()) {
    if (meta.bestScore <= 4.5 && (!fallback || meta.bestScore < fallback.score)) {
      fallback = { code, score: meta.bestScore };
    }
  }
  return fallback?.code || null;
}

/**
 * อ่านบาร์โค้ดจาก File/Blob บนเบราว์เซอร์ด้วย Canvas (ใช้เป็นตัวสำรอง/หลักเมื่อไม่มี BarcodeDetector)
 */
export async function detectBarcodeWithCanvas(file, { onProgress } = {}) {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return null;
  onProgress?.(0.15, 'กำลังเตรียมภาพบาร์โค้ด…');
  let bmp = null;
  const canvas = document.createElement('canvas');
  try {
    bmp = await createImageBitmap(file);
    const passes = [1400, 960];
    for (let p = 0; p < passes.length; p++) {
      const targetMax = passes[p];
      const largest = Math.max(bmp.width, bmp.height) || 1;
      const scale = largest > targetMax ? targetMax / largest : 1;
      canvas.width = Math.max(1, Math.round(bmp.width * scale));
      canvas.height = Math.max(1, Math.round(bmp.height * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.filter = p === 0 ? 'none' : 'contrast(1.35)';
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      onProgress?.(p === 0 ? 0.45 : 0.72, 'กำลังวิเคราะห์แท่งบาร์โค้ด…');
      await new Promise(resolve => setTimeout(resolve, 0));
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = decodeBarcodeFromImageData(imgData);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (decoded) {
        onProgress?.(0.9, 'พบบาร์โค้ดแล้ว');
        return decoded;
      }
    }
    return null;
  } finally {
    try { bmp?.close?.(); } catch {}
    canvas.width = 0;
    canvas.height = 0;
  }
}
