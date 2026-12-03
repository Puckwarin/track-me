import { describe, expect, it } from 'vitest';
import {
  decodeBarcodeFromImageData,
  decodeEanFromScanline,
  isValidEanCheckDigit
} from './barcodeScanner.js';

const L_CODES = [
  '0001101', '0011001', '0010011', '0111101', '0100011',
  '0110001', '0101111', '0111011', '0110111', '0001011'
];
const G_CODES = [
  '0100111', '0110011', '0011011', '0100001', '0011101',
  '0111001', '0000101', '0010001', '0001001', '0010111'
];
const R_CODES = [
  '1110010', '1100110', '1101100', '1000010', '1011100',
  '1001110', '1010000', '1000100', '1001000', '1110100'
];
const PARITY = [
  'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
  'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'
];

function computeEan13Check(first12) {
  const digits = first12.split('').map(Number);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += digits[i] * (i % 2 === 0 ? 1 : 3);
  return String((10 - (sum % 10)) % 10);
}

function encodeEan13Bits(code) {
  const first = Number(code[0]);
  const parity = PARITY[first];
  let bits = '00000000' + '101';
  for (let i = 0; i < 6; i++) {
    const d = Number(code[i + 1]);
    bits += parity[i] === 'G' ? G_CODES[d] : L_CODES[d];
  }
  bits += '01010';
  for (let i = 6; i < 12; i++) {
    const d = Number(code[i + 1]);
    bits += R_CODES[d];
  }
  bits += '101' + '00000000';
  return bits;
}

function encodeEan8Bits(code) {
  let bits = '00000000' + '101';
  for (let i = 0; i < 4; i++) bits += L_CODES[Number(code[i])];
  bits += '01010';
  for (let i = 4; i < 8; i++) bits += R_CODES[Number(code[i])];
  bits += '101' + '00000000';
  return bits;
}

function bitsToScanline(bits, modulePx = 3, { reverse = false, shade = false } = {}) {
  const arr = [];
  for (let i = 0; i < bits.length; i++) {
    const isDark = bits[i] === '1';
    for (let px = 0; px < modulePx; px++) {
      const grad = shade ? ((i / bits.length) * 35) : 0;
      const v = isDark ? Math.round(18 + grad) : Math.round(248 - grad * 0.4);
      arr.push(v);
    }
  }
  const row = new Float32Array(arr);
  return reverse ? row.reverse() : row;
}

function renderBarcodeImageData(bits, { width = 420, height = 180, vertical = false, modulePx = 3 } = {}) {
  const data = new Uint8ClampedArray(width * height * 4);
  data.fill(248);

  const barSpan = bits.length * modulePx;
  const startOffset = vertical
    ? Math.floor((height - barSpan) / 2)
    : Math.floor((width - barSpan) / 2);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const axisPos = vertical ? y : x;
      const crossPos = vertical ? x : y;
      const crossLimit = vertical ? width : height;
      const inBand = crossPos >= Math.floor(crossLimit * 0.2) && crossPos <= Math.floor(crossLimit * 0.8);
      const bitIdx = Math.floor((axisPos - startOffset) / modulePx);
      const isDark = inBand && bitIdx >= 0 && bitIdx < bits.length && bits[bitIdx] === '1';
      const v = isDark ? 20 : 246;
      const idx = (y * width + x) * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }
  return { data, width, height };
}

describe('Pure-JS 1D barcode decoder (barcodeScanner.js)', () => {
  it('validates EAN-13, UPC-A, and EAN-8 check digits properly', () => {
    const thaiEan13 = '885123456789' + computeEan13Check('885123456789');
    expect(isValidEanCheckDigit(thaiEan13)).toBe(true);
    expect(isValidEanCheckDigit('8851234567890')).toBe(thaiEan13.endsWith('0'));
    expect(isValidEanCheckDigit('96385074')).toBe(true);
    expect(isValidEanCheckDigit('96385075')).toBe(false);
    expect(isValidEanCheckDigit('12345')).toBe(false);
  });

  it('decodes EAN-13 scanlines at normal and 180° flipped orientations with uneven lighting', () => {
    const code = '885012345678' + computeEan13Check('885012345678');
    const bits = encodeEan13Bits(code);

    const normalHit = decodeEanFromScanline(bitsToScanline(bits, 3));
    expect(normalHit).toMatchObject({ code, format: 'ean_13' });

    const reversedShadedHit = decodeEanFromScanline(bitsToScanline(bits, 3, { reverse: true, shade: true }));
    expect(reversedShadedHit).toMatchObject({ code, format: 'ean_13' });
  });

  it('decodes UPC-A (12 digits with leading 0) and EAN-8 scanlines', () => {
    const upcaPrefix = '001234567890';
    const upca13 = upcaPrefix + computeEan13Check(upcaPrefix);
    const upcBits = encodeEan13Bits(upca13);
    expect(decodeEanFromScanline(bitsToScanline(upcBits, 3))).toMatchObject({ code: upca13, format: 'ean_13' });

    const ean8 = '96385074';
    const ean8Bits = encodeEan8Bits(ean8);
    expect(decodeEanFromScanline(bitsToScanline(ean8Bits, 4))).toMatchObject({ code: ean8, format: 'ean_8' });
  });

  it('decodes horizontal and 90° vertical barcodes from synthetic RGBA ImageData', () => {
    const code = '885987654321' + computeEan13Check('885987654321');
    const bits = encodeEan13Bits(code);

    const horizImg = renderBarcodeImageData(bits, { width: 420, height: 180, vertical: false, modulePx: 3 });
    expect(decodeBarcodeFromImageData(horizImg)).toBe(code);

    const vertImg = renderBarcodeImageData(bits, { width: 220, height: 420, vertical: true, modulePx: 3 });
    expect(decodeBarcodeFromImageData(vertImg)).toBe(code);
  });
});
