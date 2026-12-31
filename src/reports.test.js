import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { state } from './state.js';
import { PREVIEW_UID } from './preview.js';
import { toCsv } from './util.js';
import {
  buildExpenseReportCsvRows,
  mountReport,
  resetReportState,
  resolveExpenseReportDetail
} from './reports.js';

function createReportDomHarness() {
  const byId = new Map();
  class Node {
    constructor(tag = 'div', id = '') {
      this.tagName = tag.toUpperCase();
      this.id = id;
      this.value = '';
      this.checked = true;
      this.disabled = false;
      this.dataset = {};
      this.attrs = {};
      this.listeners = new Map();
      this.classList = {
        _set: new Set(),
        add: (...c) => c.forEach(x => this.classList._set.add(x)),
        remove: (...c) => c.forEach(x => this.classList._set.delete(x)),
        toggle: (c, f) => (f ? this.classList._set.add(c) : this.classList._set.delete(c)),
        contains: c => this.classList._set.has(c)
      };
      this._html = '';
    }
    set innerHTML(v) {
      this._html = String(v ?? '');
      const idRe = /id="([^"]+)"/g;
      let m;
      while ((m = idRe.exec(this._html)) !== null) {
        if (!byId.has(m[1])) byId.set(m[1], new Node('div', m[1]));
      }
    }
    get innerHTML() { return this._html; }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    async click() {
      for (const fn of this.listeners.get('click') || []) {
        await fn({ currentTarget: this, target: this });
      }
    }
    querySelector(sel) {
      if (sel.startsWith('#')) return byId.get(sel.slice(1)) || null;
      return null;
    }
    remove() {}
  }

  const root = new Node('div', 'report-root');
  byId.set('report-root', root);
  const createdAnchors = [];

  vi.stubGlobal('document', {
    body: {
      appendChild(el) { createdAnchors.push(el); return el; },
      querySelector: sel => root.querySelector(sel)
    },
    createElement(tag) {
      return new Node(tag);
    },
    querySelector: sel => root.querySelector(sel),
    querySelectorAll: () => []
  });
  vi.stubGlobal('window', { print: vi.fn(), addEventListener: vi.fn() });

  return { root, byId, createdAnchors };
}

describe('expense health report detail resolution & export', () => {
  beforeEach(() => {
    state.isPreview = true;
    state.uid = PREVIEW_UID;
    state.period = [];
    state.body = [];
    state.symptoms = [];
    state.workouts = [];
    state.labs = [];
    state.expenses = [];
  });

  afterEach(() => {
    resetReportState();
    state.isPreview = false;
    state.uid = null;
    state.expenses = [];
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('resolves detail in strict order merchant -> payee -> title -> note -> category', () => {
    expect(resolveExpenseReportDetail({
      merchant: 'ร้านกาแฟหน้าบ้าน',
      payee: 'ผู้รับเงินเดิม',
      title: 'ชื่อเดิม',
      note: 'ลาเต้เย็น',
      category: 'อาหาร'
    })).toBe('ร้านกาแฟหน้าบ้าน');

    expect(resolveExpenseReportDetail({
      merchant: '   ',
      payee: 'ผู้รับเงิน Legacy',
      title: 'Legacy Title',
      note: 'โน้ต',
      category: 'ช้อปปิ้ง'
    })).toBe('ผู้รับเงิน Legacy');

    expect(resolveExpenseReportDetail({
      payee: 'Payee Only',
      category: 'เดินทาง'
    })).toBe('Payee Only');

    expect(resolveExpenseReportDetail({
      merchant: '   ',
      title: 'Legacy Title',
      note: 'โน้ต',
      category: 'ช้อปปิ้ง'
    })).toBe('Legacy Title');

    expect(resolveExpenseReportDetail({
      note: 'หมายเหตุเท่านั้น',
      category: 'เดินทาง'
    })).toBe('หมายเหตุเท่านั้น');

    expect(resolveExpenseReportDetail({
      category: 'สุขภาพ'
    })).toBe('สุขภาพ');

    expect(resolveExpenseReportDetail({})).toBe('');
  });

  it('builds 6-column expense CSV preserving signs, formula neutralization, Unicode, and merchant detail', () => {
    const rows = buildExpenseReportCsvRows([
      {
        date: '2026-12-01',
        type: 'transfer',
        category: 'โอนเงิน',
        merchant: 'ควรข้ามรายการโอน',
        amount: 500
      },
      {
        date: '2026-12-02',
        type: 'expense',
        category: 'อาหาร',
        merchant: '=HYPERLINK("https://evil.example","Café ไทย")',
        note: 'มื้อกลางวัน',
        amount: 145
      },
      {
        date: '2026-12-03',
        type: 'income',
        category: 'เงินเดือน',
        title: 'โบนัสปลายปี',
        note: '',
        amount: 5000
      }
    ]);

    expect(rows[0]).toEqual(['วันที่', 'ประเภท', 'หมวดหมู่', 'รายละเอียด', 'จำนวนเงิน', 'หมายเหตุ']);
    expect(rows).toHaveLength(3);
    expect(rows[1]).toEqual([
      '2026-12-02',
      'รายจ่าย',
      'อาหาร',
      '=HYPERLINK("https://evil.example","Café ไทย")',
      145,
      'มื้อกลางวัน'
    ]);
    expect(rows[2]).toEqual(['2026-12-03', 'รายรับ', 'เงินเดือน', 'โบนัสปลายปี', 5000, '']);

    const csv = toCsv(rows);
    expect(csv.startsWith('\ufeff')).toBe(true);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain('โบนัสปลายปี');
  });

  it('renders merchant details in HTML preview safely escaped and exports matching CSV through DOM', async () => {
    const { root, byId, createdAnchors } = createReportDomHarness();
    state.expenses = [
      {
        id: 'exp-1',
        date: '2026-12-10',
        type: 'expense',
        category: 'อาหาร',
        merchant: 'ร้านก๋วยเตี๋ยว <script>alert(1)</script>',
        note: 'เส้นเล็กต้มยำ',
        amount: 65
      },
      {
        id: 'exp-2',
        date: '2026-12-11',
        type: 'income',
        category: 'รายรับเสริม',
        merchant: '',
        title: 'ค่าจ้างออกแบบ',
        note: '',
        amount: 2500
      },
      {
        id: 'exp-3',
        date: '2026-12-12',
        type: 'expense',
        category: 'สุขภาพ',
        merchant: '',
        title: '',
        note: '',
        amount: 320
      },
      {
        id: 'exp-4',
        date: '2026-12-13',
        type: 'expense',
        category: 'เดินทาง',
        merchant: '   ',
        payee: 'Grab <img src=x onerror=alert(1)>',
        note: 'ไปสนามบิน\nด่วน',
        amount: 280
      }
    ];

    mountReport(root);
    byId.get('r-from').value = '2026-12-01';
    byId.get('r-to').value = '2026-12-31';

    await byId.get('r-gen').click();
    await new Promise(resolve => setTimeout(resolve, 10));

    const previewHtml = byId.get('report-preview').innerHTML;
    expect(previewHtml).toContain('ร้านก๋วยเตี๋ยว &lt;script&gt;alert(1)&lt;/script&gt;');
    expect(previewHtml).not.toContain('<script>alert(1)</script>');
    expect(previewHtml).toContain('Grab &lt;img src=x onerror=alert(1)&gt;');
    expect(previewHtml).not.toContain('<img src=x onerror=alert(1)>');
    expect(previewHtml).toContain('ค่าจ้างออกแบบ');
    expect(previewHtml).toContain('สุขภาพ');
    expect(previewHtml).toContain('-฿65');
    expect(previewHtml).toContain('+฿2,500');

    let downloadedBlob = null;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(blob => {
      downloadedBlob = blob;
      return 'blob:report-test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    byId.get('r-csv-kind').value = 'expense';
    await byId.get('r-csv').click();
    await new Promise(resolve => setTimeout(resolve, 10));

    expect(createdAnchors.length).toBeGreaterThan(0);
    expect(downloadedBlob).toBeTruthy();
    const csvText = await downloadedBlob.text();
    expect(csvText).toContain('ร้านก๋วยเตี๋ยว <script>alert(1)</script>');
    expect(csvText).toContain('Grab <img src=x onerror=alert(1)>');
    expect(csvText).toContain('"ไปสนามบิน\nด่วน"');
    expect(csvText).toContain('ค่าจ้างออกแบบ');
    expect(csvText).toContain('สุขภาพ');
  });

  it('covers merchant-only, missing merchant fallback, all CSV formula prefixes, negative amounts, quotes/commas, and unchanged finance totals', () => {
    expect(resolveExpenseReportDetail({ merchant: '7-Eleven', category: 'อาหาร' })).toBe('7-Eleven');
    expect(resolveExpenseReportDetail({ title: 'ค่าเน็ตบ้าน', category: 'สาธารณูปโภค' })).toBe('ค่าเน็ตบ้าน');

    const rows = buildExpenseReportCsvRows([
      { date: '2026-12-01', type: 'expense', category: 'อาหาร', merchant: 'ร้านA, "พิเศษ"', note: '-100+tax', amount: 200 },
      { date: '2026-12-02', type: 'expense', category: 'เดินทาง', merchant: '=SUM(A1:A2)', note: '\t=CMD()\r@calc', amount: -150 },
      { date: '2026-12-03', type: 'expense', category: 'บันเทิง', merchant: ' +2+2', note: '\n-evil', amount: 300 },
      { date: '2026-12-04', type: 'income', category: 'คืนเงิน', merchant: '@refund', note: '   =1+1', amount: 450 }
    ]);

    expect(rows[1][3]).toBe('ร้านA, "พิเศษ"');
    const csv = toCsv(rows);
    expect(csv.startsWith('\ufeff')).toBe(true);
    expect(csv).toContain('"ร้านA, ""พิเศษ"""');
    expect(csv).toContain(",'-100+tax");
    expect(csv).toContain(",'=SUM(A1:A2),-150,");
    expect(csv).toContain("\"'\t=CMD()\r@calc\"");
    expect(csv).toContain("'+2+2,");
    expect(csv).toContain("\"'\n-evil\"");
    expect(csv).toContain(",'@refund,");
    expect(csv).toContain(",'   =1+1");
  });

  it('displays the generated report date range badge and warns when date inputs change after generation', async () => {
    const { root, byId } = createReportDomHarness();
    mountReport(root);
    byId.get('r-from').value = '2026-11-01';
    byId.get('r-to').value = '2026-11-30';

    await byId.get('r-gen').click();
    await new Promise(resolve => setTimeout(resolve, 10));

    expect(byId.get('r-from').disabled).toBe(false);
    expect(byId.get('r-to').disabled).toBe(false);
    expect(byId.get('report-preview').innerHTML).toContain('id="r-preview-range"');
    expect(byId.get('r-range-stale-note').classList.contains('hidden')).toBe(true);

    byId.get('r-from').value = '2026-10-01';
    for (const fn of byId.get('r-from').listeners.get('change') || []) {
      fn({ currentTarget: byId.get('r-from'), target: byId.get('r-from') });
    }
    expect(byId.get('r-range-stale-note').classList.contains('hidden')).toBe(false);
    expect(byId.get('r-range-stale-note').textContent).toContain('กด "สร้างรายงาน" เพื่ออัปเดต');

    byId.get('r-from').value = '2026-11-01';
    for (const fn of byId.get('r-from').listeners.get('change') || []) {
      fn({ currentTarget: byId.get('r-from'), target: byId.get('r-from') });
    }
    expect(byId.get('r-range-stale-note').classList.contains('hidden')).toBe(true);
  });
});

