import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase/firestore', () => ({
  addDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  setDoc: vi.fn(),
  doc: vi.fn(),
  writeBatch: vi.fn()
}));

vi.mock('./firebase.js', () => ({
  db: {},
  userCol: vi.fn(),
  userDoc: vi.fn()
}));

vi.mock('./firestore.js', () => ({
  db: {},
  userCol: vi.fn(),
  userDoc: vi.fn()
}));

vi.mock('./sync.js', () => ({
  watch: vi.fn(),
  syncLineText: vi.fn(() => 'ซิงค์ล่าสุดแล้ว'),
  renderSyncStatus: vi.fn()
}));

vi.mock('./preview.js', () => ({
  guardPreviewWrite: vi.fn(() => false),
  isPreviewMode: vi.fn(() => false)
}));

vi.mock('./push.js', () => ({
  syncPeriodRemindToPush: vi.fn(),
  checkAndDispatchForegroundReminders: vi.fn(async () => ({ dispatched: 0, dueCount: 0, missedCount: 0, collapsed: false }))
}));

import { state } from './state.js';
import { renderSummary } from './summary.js';
import { bindSwipeRows, closeAllSwipeRows } from './ui.js';
import { trackedSources, collectReminders, remindersForDate } from './reminders.js';

const readSrc = relPath => readFileSync(resolve(process.cwd(), relPath), 'utf8');

function createClassList(el) {
  const tokens = () => new Set(String(el.className || '').split(/\s+/).filter(Boolean));
  const write = set => { el.className = [...set].join(' '); };
  return {
    add(...names) {
      const s = tokens();
      for (const n of names) if (n) s.add(n);
      write(s);
    },
    remove(...names) {
      const s = tokens();
      for (const n of names) s.delete(n);
      write(s);
    },
    toggle(name, force) {
      const s = tokens();
      const has = s.has(name);
      const next = force !== undefined ? Boolean(force) : !has;
      if (next) s.add(name);
      else s.delete(name);
      write(s);
      return next;
    },
    contains(name) {
      return tokens().has(name);
    }
  };
}

function createV65DomHarness() {
  const docListeners = new Map();
  const winListeners = new Map();
  const ids = new Map();

  class FakeEl {
    constructor(tag = 'div', attrs = {}) {
      this.tagName = tag.toUpperCase();
      this.id = attrs.id || '';
      this.className = attrs.className || '';
      this.attrs = { ...attrs };
      this.dataset = {};
      this.style = {
        props: {},
        setProperty: (k, v) => { this.style.props[k] = String(v); },
        getPropertyValue: k => this.style.props[k] || ''
      };
      this.classList = createClassList(this);
      this.listeners = new Map();
      this.children = [];
      this.parentElement = null;
      this.isConnected = true;
      this.offsetWidth = 0;
      this._innerHTML = '';
      this._nodesByQuery = new Map();
    }

    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === 'id') this.id = String(v);
      if (k === 'class') this.className = String(v);
    }

    getAttribute(k) {
      return this.attrs[k] ?? null;
    }

    removeAttribute(k) {
      delete this.attrs[k];
    }

    appendChild(child) {
      child.parentElement = this;
      child.isConnected = this.isConnected;
      this.children.push(child);
      return child;
    }

    contains(node) {
      if (node === this) return true;
      return this.children.some(c => c.contains?.(node));
    }

    getBoundingClientRect() {
      return { left: 0, top: 0, width: this.offsetWidth || 0, height: 44 };
    }

    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }

    dispatch(type, event = {}) {
      const target = event.target || this;
      const ev = {
        target,
        defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() {},
        stopImmediatePropagation() {},
        ...event
      };
      for (const fn of [...(this.listeners.get(type) || [])]) fn(ev);
      return ev;
    }

    matches(sel) {
      if (sel.startsWith('.')) return this.classList.contains(sel.slice(1));
      if (sel.startsWith('#')) return this.id === sel.slice(1);
      const attrMatch = sel.match(/^\[([^=\]]+)\]$/);
      if (attrMatch) return attrMatch[1] in this.attrs;
      return false;
    }

    closest(sel) {
      const parts = sel.split(',').map(s => s.trim()).filter(Boolean);
      let cur = this;
      while (cur) {
        if (parts.some(p => cur.matches?.(p))) return cur;
        cur = cur.parentElement;
      }
      return null;
    }

    querySelector(sel) {
      if (sel.startsWith('#')) return this._nodesByQuery.get(sel) || ids.get(sel.slice(1)) || null;
      for (const c of this.children) {
        if (c.matches?.(sel)) return c;
        const deep = c.querySelector?.(sel);
        if (deep) return deep;
      }
      return null;
    }

    querySelectorAll(sel) {
      const out = [];
      const walk = node => {
        for (const c of node.children || []) {
          if (c.matches?.(sel)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }

    set innerHTML(html) {
      this._innerHTML = String(html || '');
      if (this.id === 'health-snapshot') {
        const range30 = new FakeEl('button', { className: 'tm-seg-btn', 'data-hs-range': '30' });
        range30.dataset.hsRange = '30';
        range30.parentElement = this;
        const modeLine = new FakeEl('button', { className: 'tm-seg-btn', 'data-hs-mode': 'line' });
        modeLine.dataset.hsMode = 'line';
        modeLine.parentElement = this;
        const modeBar = new FakeEl('button', { className: 'tm-seg-btn', 'data-hs-mode': 'bar' });
        modeBar.dataset.hsMode = 'bar';
        modeBar.parentElement = this;
        const chartStage = new FakeEl('div', { id: 'hs-chart-stage', className: 'hs-chart-stage' });
        chartStage.parentElement = this;
        this.children = [range30, modeLine, modeBar, chartStage];
        this._nodesByQuery.set('#hs-chart-stage', chartStage);
        ids.set('hs-chart-stage', chartStage);
      }
    }

    get innerHTML() {
      return this._innerHTML;
    }
  }

  const rootBody = new FakeEl('body');
  const doc = {
    body: rootBody,
    createElement(tag) {
      return new FakeEl(tag);
    },
    getElementById(id) {
      return ids.get(id) || null;
    },
    querySelector(sel) {
      if (sel.startsWith('#')) return ids.get(sel.slice(1)) || null;
      return rootBody.querySelector(sel);
    },
    querySelectorAll(sel) {
      if (sel === '.tm-swipe-row.is-open-left, .tm-swipe-row[data-swipe-dir]') {
        return rootBody.querySelectorAll('.tm-swipe-row').filter(
          r => r.classList.contains('is-open-left') || r.getAttribute('data-swipe-dir') !== null
        );
      }
      if (sel === '.tm-swipe-row.is-open-left') {
        return rootBody.querySelectorAll('.tm-swipe-row').filter(r => r.classList.contains('is-open-left'));
      }
      return rootBody.querySelectorAll(sel);
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    }
  };

  const win = {
    matchMedia: () => ({ matches: false }),
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    }
  };

  vi.stubGlobal('Element', FakeEl);
  vi.stubGlobal('HTMLElement', FakeEl);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', win);
  vi.stubGlobal('requestAnimationFrame', cb => { if (typeof cb === 'function') cb(); return 1; });
  vi.stubGlobal('localStorage', {
    _m: new Map(),
    getItem(k) { return this._m.get(k) ?? null; },
    setItem(k, v) { this._m.set(k, String(v)); },
    removeItem(k) { this._m.delete(k); }
  });

  return {
    FakeEl,
    registerId(el) {
      if (el.id) ids.set(el.id, el);
      rootBody.appendChild(el);
      return el;
    }
  };
}

describe('UX/UI Overhaul v6.5.0 (Phases A–C): Runtime Behavior & Contracts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.uid = 'user-v65';
    state.isPreview = false;
    state.loaded = { period: true, body: true };
    state.period = [];
    state.body = [];
    state.expenses = [];
    state.workouts = [];
    state.petProfiles = [];
    state.petCare = [];
    state.replacements = [];
    state.trackedProducts = [];
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('Phase A — Quick Wins', () => {
    it('renders Health Snapshot card on Home with loading skeleton, empty CTA, and unified Weight+Sleep+Steps chart controls', () => {
      const harness = createV65DomHarness();
      const host = harness.registerId(new harness.FakeEl('div', { id: 'health-snapshot' }));

      // Loading state before body records arrive
      state.loaded = { period: false, body: false };
      state.body = [];
      renderSummary();
      expect(host.innerHTML).toContain('hs-skeleton');

      // Empty state once loaded with no body metrics
      state.loaded = { period: true, body: true };
      renderSummary();
      expect(host.innerHTML).toContain('ยังไม่มีข้อมูลน้ำหนัก การนอน หรือก้าวเดิน');
      expect(host.innerHTML).toContain('data-page-go="body"');

      // Populated Health Snapshot combining weight, sleep, and steps in one chart
      const now = new Date();
      const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const shift = delta => { const d = new Date(now); d.setDate(d.getDate() + delta); return ymd(d); };
      state.body = [
        { date: shift(-10), weight: 55.5, sleepHours: 6.5, steps: 7100 },
        { date: shift(-2), weight: 55.0, sleepHours: 7.0, steps: 6500 },
        { date: shift(0), weight: 54.5, sleepHours: 7.5, steps: 9100 }
      ];
      renderSummary();
      expect(host.innerHTML).toContain('54.5<small> กก.</small>');
      expect(host.innerHTML).toContain('7.5<small> ชม.</small>');
      expect(host.innerHTML).toContain('9,100<small> ก้าว</small>');
      expect(host.innerHTML).toContain('hs-dot-weight');
      expect(host.innerHTML).toContain('hs-dot-sleep');
      expect(host.innerHTML).toContain('hs-step-bar');

      const range7 = new harness.FakeEl('button', { className: 'tm-seg-btn', 'data-hs-range': '7' });
      range7.dataset.hsRange = '7';
      host.appendChild(range7);
      host.dispatch('click', { target: range7 });
      expect(host.innerHTML).toContain('data-hs-range="7" aria-pressed="true"');
      expect(host.innerHTML).toContain('hs-delta-badge is-neutral');
      expect(host.innerHTML).toContain('-1 กก.');
      expect(host.innerHTML).toContain('hs-delta-badge is-positive');
      expect(host.innerHTML).toContain('+1 ชม.');
      expect(host.innerHTML).toContain('+2,000');

      const rangeBtn = host.children.find(c => c.dataset?.hsRange === '30');
      expect(rangeBtn).toBeTruthy();
      host.dispatch('click', { target: rangeBtn });
      expect(host.innerHTML).toContain('data-hs-range="30" aria-pressed="true"');

      // Switch chart visualization type from combo -> line -> bar and persist preference
      expect(host.innerHTML).toContain('data-hs-mode="combo" aria-pressed="true"');
      const lineBtn = host.children.find(c => c.dataset?.hsMode === 'line');
      expect(lineBtn).toBeTruthy();
      host.dispatch('click', { target: lineBtn });
      expect(host.innerHTML).toContain('data-hs-mode="line" aria-pressed="true"');
      expect(host.innerHTML).toContain('hs-svg--line');
      expect(host.innerHTML).toContain('hs-dot-steps');
      expect(localStorage.getItem('hs_chart_mode_user-v65')).toBe('line');

      const barBtn = host.children.find(c => c.dataset?.hsMode === 'bar');
      expect(barBtn).toBeTruthy();
      host.dispatch('click', { target: barBtn });
      expect(host.innerHTML).toContain('data-hs-mode="bar" aria-pressed="true"');
      expect(host.innerHTML).toContain('hs-svg--bar');
      expect(host.innerHTML).toContain('hs-bar-weight');
      expect(host.innerHTML).toContain('hs-bar-sleep');
      expect(host.innerHTML).toContain('hs-bar-steps');
      expect(localStorage.getItem('hs_chart_mode_user-v65')).toBe('bar');
    });

    it('renders inline meal donut legend on Home and Food, and keeps Care & Period banner consistent', () => {
      const homeSrc = readSrc('src/home.js');
      const homeCss = readSrc('src/home.css');
      const foodSrc = readSrc('src/food.js');
      expect(homeSrc).toContain('class="hx-hero-legend"');
      expect(homeCss).toContain('.hx-hero-legend');
      expect(foodSrc).toContain('id="f-meals-legend" class="hx-hero-legend hidden"');

      const careSrc = readSrc('src/care.js');
      expect(careSrc).toContain('สุขภาพและการดูแลสัตว์เลี้ยง');
      expect(careSrc).toContain('บันทึกอาการน้อง');
      expect(careSrc).toContain("iconSvg('remind'");
      expect(careSrc).not.toContain('bg-rose-50/70');

      const periodSrc = readSrc('src/period.js');
      expect(periodSrc).toContain("iconSvg('period', { size: 16");
      expect(periodSrc).toContain('id="rem-x"');
      expect(periodSrc).toContain('min-h-[44px]');
    });

    it('merges Home widget + navigation customization into #st-home-widget-settings and simplifies Settings copy', () => {
      const settingsSrc = readSrc('src/settings.js');
      expect(settingsSrc).toContain('ปรับแต่งหน้าแรก เมนู และทางลัด');
      expect(settingsSrc).toContain('id="st-home-widget-settings"');
      expect(settingsSrc).toContain('id="st-nav-customize"');
      expect(settingsSrc).toContain('mountNavigationSettings($(\'#st-nav-customize\', el))');
      expect(settingsSrc).toContain('คีย์ระบบแจ้งเตือน (สำหรับผู้ดูแลระบบ)');
      expect(settingsSrc).toContain('<details class="tm-details rounded-xl');
    });
  });

  describe('Phase B — Mobile Ergonomics & Clarity', () => {
    it('hydrates 44px reveal buttons in bindSwipeRows(), toggles .is-open-left/--swipe-x/aria-expanded, and closes sibling rows', () => {
      const harness = createV65DomHarness();
      const list = new harness.FakeEl('div', { id: 'swipe-list' });
      harness.registerId(list);

      const mkRow = (id, single = false) => {
        const row = new harness.FakeEl('div', { id, className: 'tm-swipe-row' });
        const actions = new harness.FakeEl('div', {
          className: single ? 'tm-swipe-actions tm-swipe-actions--single' : 'tm-swipe-actions'
        });
        actions.offsetWidth = single ? 72 : 136;
        const card = new harness.FakeEl('div', { className: 'tm-swipe-card' });
        row.appendChild(actions);
        row.appendChild(card);
        list.appendChild(row);
        return row;
      };

      const row1 = mkRow('row-1', false);
      const row2 = mkRow('row-2', true);

      bindSwipeRows(list);

      const btn1 = row1.querySelector('[data-swipe-reveal]');
      const btn2 = row2.querySelector('[data-swipe-reveal]');
      expect(btn1).toBeTruthy();
      expect(btn2).toBeTruthy();
      expect(row1.classList.contains('has-swipe-reveal')).toBe(true);
      expect(btn1.getAttribute('aria-label')).toBe('เปิดเมนูแก้ไขหรือลบ');
      expect(btn1.getAttribute('aria-expanded')).toBe('false');

      // Open row 1
      list.dispatch('click', { target: btn1 });
      expect(row1.classList.contains('is-open-left')).toBe(true);
      expect(row1.style.getPropertyValue('--swipe-x')).toBe('-136px');
      expect(btn1.getAttribute('aria-expanded')).toBe('true');

      // Open row 2 -> row 1 resets automatically
      list.dispatch('click', { target: btn2 });
      expect(row2.classList.contains('is-open-left')).toBe(true);
      expect(row2.style.getPropertyValue('--swipe-x')).toBe('-72px');
      expect(btn2.getAttribute('aria-expanded')).toBe('true');
      expect(row1.classList.contains('is-open-left')).toBe(false);
      expect(row1.style.getPropertyValue('--swipe-x')).toBe('0px');
      expect(btn1.getAttribute('aria-expanded')).toBe('false');

      // Click row 2 reveal button again -> closes self
      list.dispatch('click', { target: btn2 });
      expect(row2.classList.contains('is-open-left')).toBe(false);
      expect(btn2.getAttribute('aria-expanded')).toBe('false');

      // Open again and verify closeAllSwipeRows resets cleanly
      list.dispatch('click', { target: btn1 });
      expect(row1.classList.contains('is-open-left')).toBe(true);
      closeAllSwipeRows(document);
      expect(row1.classList.contains('is-open-left')).toBe(false);

      const css = readSrc('src/style.css');
      expect(css).toContain('.tm-swipe-reveal-btn');
      expect(css).toContain('min-width: 44px');
      expect(css).toContain('.tm-swipe-row.has-swipe-reveal > .tm-swipe-card');
    });

    it('updates swipe hints across all 10 mobile lists, adds Food jump/meal move, clarifies Workout footer, and restores + quick-add nav', () => {
      for (const file of [
        'src/food.js', 'src/symptoms.js', 'src/remindLog.js', 'src/body.js', 'src/workout.js',
        'src/care.js', 'src/period.js', 'src/expense.js', 'src/inventory.js', 'src/lab.js'
      ]) {
        expect(readSrc(file)).toContain('แตะ ⋯ หรือปัดซ้าย');
      }

      const foodSrc = readSrc('src/food.js');
      expect(foodSrc).toContain('id="f-jump-list"');
      expect(foodSrc.indexOf('id="f-swipe-hint"')).toBeLessThan(foodSrc.indexOf('id="f-body"'));
      expect(foodSrc).toContain('has-swipe-reveal');
      expect(foodSrc).toContain('data-swipe-reveal');
      expect(foodSrc).toContain('id="fl-meal"');

      const workoutSrc = readSrc('src/workout.js');
      expect(workoutSrc).toContain('เชื่อมกับแถบวันด้านบน (เลือกย้อนหลังได้)');
      expect(workoutSrc).toContain('id="w-copy-tpl"');
      expect(workoutSrc).toContain("iconSvg('link'");
      expect(workoutSrc).toContain("iconSvg('workout'");

      const html = readSrc('index.html');
      expect(html).toContain('id="btn-quick-add" type="button" class="nav-plus" data-ph-icon="plus"');
      expect(html).toContain('data-nav="health" data-tab="workout"');
      expect(html).not.toContain('data-ph-icon="more"');
      expect(html).not.toContain('<span>เพิ่มเติม</span>');
    });
  });

  describe('Phase C — Structural Polish & Cross-Flow', () => {
    it('supports data-focus / detail.focus cross-navigation in app.js and 3-way reminders <-> remindLog <-> settings <-> inventory links', () => {
      createV65DomHarness();
      const appSrc = readSrc('src/app.js');
      expect(appSrc).toContain('button.dataset.focus || null');
      expect(appSrc).toContain('e.detail?.focus || null');

      // Runtime iconKey check on trackedSources / collectReminders / remindersForDate
      state.petProfiles = [{ id: 'p-1', name: 'โมจิ' }];
      state.petCare = [{ id: 'pc-1', petId: 'p-1', type: 'อาบน้ำ', nextDate: '2026-11-28', remindDays: 7, done: false }];
      state.replacements = [
        { id: 'r-1', name: 'ต่อประกัน', category: 'เอกสาร/ประกัน/ภาษี', nextDate: '2026-11-28', remindDays: 7, done: false },
        { id: 'r-2', name: 'เปลี่ยนไส้กรอง', category: 'เปลี่ยนของ', nextDate: '2026-11-28', remindDays: 7, done: false }
      ];
      state.trackedProducts = [{ id: 'tp-1', name: 'วิตามิน', quantity: 1, lowAt: 2, expiryDate: '2026-11-28', remindDays: 30 }];

      const sources = trackedSources();
      expect(sources.map(s => s.iconKey)).toEqual(['care', 'report', 'cycle', 'weekly']);
      expect(sources.every(s => typeof s.icon === 'string' && s.icon.length > 0)).toBe(true);

      const due = collectReminders();
      expect(due.some(r => r.iconKey === 'inventory')).toBe(true);
      expect(remindersForDate('2026-11-28').length).toBeGreaterThanOrEqual(4);

      const remSrc = readSrc('src/reminders.js');
      expect(remSrc).toContain('data-page-go="remind"');
      expect(remSrc).not.toContain('id="nt-device-clear-card"');
      expect(remSrc).not.toContain('id="nt-period-days"');

      const logSrc = readSrc('src/remindLog.js');
      expect(logSrc).toContain('data-page-go="notifications"');
      expect(logSrc).not.toMatch(/KINDS\s*=\s*\[[^\]]*[🔄📌📄]/);
      expect(logSrc).toContain('iconSvg(iconKeyOf(x.kind),');

      const settingsSrc = readSrc('src/settings.js');
      expect(settingsSrc).toContain('data-page-go="notifications"');
      expect(settingsSrc).toContain('data-page-go="remind"');
      expect(settingsSrc).toContain('id="st-device-clear-card"');
      expect(settingsSrc).toContain('id="st-period-days"');

      const invSrc = readSrc('src/inventory.js');
      expect(invSrc).toContain('button type="button" data-page-go="remind"');
      expect(invSrc).toContain("iconSvg('pin'");
    });

    it('improves Expense month context clarity and adds inline sleep/steps form in Body without duplicate modal IDs', () => {
      const expSrc = readSrc('src/expense.js');
      expect(expSrc).toContain('>ภาพรวม<');
      expect(expSrc).toContain('>งบและเป้าหมาย<');
      expect(expSrc).toContain('เดือนที่ดู');
      expect(expSrc).toContain('data-ex-month-badge');
      expect(expSrc).toContain('id="ex-date-month-hint"');
      expect(expSrc).toContain("iconSvg('pin'");
      expect(expSrc).toContain("iconSvg('search'");

      const bodySrc = readSrc('src/body.js');
      expect(bodySrc).toContain('id="bz-inline-card"');
      expect(bodySrc).toContain('id="bz-inline-form"');
      expect(bodySrc).toContain('id="bz-sleep-slider"');
      expect(bodySrc).toContain('id="bzm-manual-box"');
      expect(bodySrc).toContain('id="bzm-date"');
      expect(bodySrc).toContain("bindSleepSliderPair(inlineSleepBox, 'bz')");
      expect(bodySrc).toContain("bindSleepSliderPair(box, 'bzm')");
    });

    it('reduces stacked headers in History & Reports, wires bidirectional Period <-> Symptoms, and finishes UI chrome icon polish', () => {
      const dashSrc = readSrc('src/dashboard.js');
      expect(dashSrc).not.toContain('db-eyebrow');
      expect(dashSrc).toContain('hidden sm:block');

      const weeklySrc = readSrc('src/weekly.js');
      expect(weeklySrc).not.toContain('สรุปช่วงเวลา</h3>');

      const periodSrc = readSrc('src/period.js');
      expect(periodSrc).toContain('id="c-tap-hint"');
      expect(periodSrc).toContain('ดู / แก้อาการ');
      expect(periodSrc).toContain("iconSvg('symptoms'");

      const sympSrc = readSrc('src/symptoms.js');
      expect(sympSrc).toContain('data-page-go="period"');

      const activeSrc = readSrc('src/workoutActive.js');
      expect(activeSrc).not.toContain('🏋️');
      expect(activeSrc).not.toContain('🎉');
      expect(activeSrc).not.toContain('💡');
      expect(activeSrc).toContain("iconSvg('check-circle'");
      expect(activeSrc).toContain("iconSvg('lightbulb'");

      const plannerSrc = readSrc('src/planner.js');
      expect(plannerSrc).not.toContain('>🔔<');
      expect(plannerSrc).toContain("iconSvg('notifications'");
      expect(plannerSrc).toContain('inferRoutineEmoji');
    });
  });
});
